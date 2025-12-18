class DocumentSummarizer {
  constructor() {
    this.currentFile = null;
    this.currentFileContent = null;
    this.MY_API_KEY = "AIzaSyAoZi3p8YG2jk8ZaMr0cyTJbUgF84Cj-qg"; // Your personal Gemini API key (hard-coded for auto use)
    this.initializeElements();
    this.setupEventListeners();
    this.updateSummarizeButton();
  }

  initializeElements() {
    this.el = {
      length: document.getElementById("summaryLength"),
      uploadArea: document.getElementById("uploadArea"),
      fileInput: document.getElementById("fileInput"),
      fileInfo: document.getElementById("fileInfo"),
      fileName: document.getElementById("fileName"),
      fileSize: document.getElementById("fileSize"),
      removeFile: document.getElementById("removeFile"),
      summarizeBtn: document.getElementById("summarizeBtn"),
      btnText: document.querySelector(".btn-text"),
      loader: document.querySelector(".btn-loader"),
      result: document.getElementById("resultsSection"),
      content: document.getElementById("summaryContent"),
      copy: document.getElementById("copyBtn"),
      download: document.getElementById("downloadBtn"),
      status: document.getElementById("statusMessage"),
    };
  }

  setupEventListeners() {
    this.el.uploadArea.onclick = () => this.el.fileInput.click();

    this.el.fileInput.onchange = (e) => {
      if (e.target.files[0]) this.handleFileSelect(e.target.files[0]);
    };

    this.el.uploadArea.ondragover = (e) => {
      e.preventDefault();
      this.el.uploadArea.classList.add("dragover");
    };

    this.el.uploadArea.ondragleave = () => {
      this.el.uploadArea.classList.remove("dragover");
    };

    this.el.uploadArea.ondrop = (e) => {
      e.preventDefault();
      this.el.uploadArea.classList.remove("dragover");
      if (e.dataTransfer.files[0])
        this.handleFileSelect(e.dataTransfer.files[0]);
    };

    this.el.removeFile.onclick = () => this.removeFile();
    this.el.summarizeBtn.onclick = () => this.summarizeDocument();
    this.el.copy.onclick = () => this.copyToClipboard();
    this.el.download.onclick = () => this.downloadSummary();

    this.el.length.onchange = () => this.updateSummarizeButton();
  }

  handleFileSelect(file) {
    if (!file) return;

    const ext = file.name.split(".").pop().toLowerCase();
    if (!["pdf", "docx"].includes(ext)) {
      return this.showStatus("Only PDF and DOCX files are supported.", "error");
    }

    this.currentFile = file;
    this.el.fileName.textContent = file.name;
    this.el.fileSize.textContent = (file.size / 1024).toFixed(1) + " KB";
    this.el.fileInfo.style.display = "block";

    this.readFile(file);
  }

  async readFile(file) {
    const ext = file.name.split(".").pop().toLowerCase();

    try {
      if (ext === "pdf") {
        this.showStatus("Extracting text from PDF...", "info");
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

        let text = "";
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          text += content.items.map((item) => item.str).join(" ") + "\n";
        }
        this.currentFileContent = text.trim();
      } else if (ext === "docx") {
        this.showStatus("Extracting text from DOCX...", "info");
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        this.currentFileContent = result.value.trim();
      }

      this.updateSummarizeButton();
      this.hideStatus();
    } catch (err) {
      console.error(err);
      this.showStatus(
        "Failed to read the file. Please try another one.",
        "error"
      );
      this.removeFile();
    }
  }

  removeFile() {
    this.currentFile = null;
    this.currentFileContent = null;
    this.el.fileInfo.style.display = "none";
    this.el.fileInput.value = "";
    this.updateSummarizeButton();
  }

  updateSummarizeButton() {
    const hasContent = !!this.currentFileContent;
    this.el.summarizeBtn.disabled = !hasContent; // Always enabled when file is loaded (no API key needed)
  }

  async summarizeDocument() {
    if (!this.currentFileContent) {
      return this.showStatus("No document content to summarize.", "error");
    }

    this.setLoadingState(true);
    this.showStatus("Generating summary with Gemini...", "info");

    try {
      const summary = await this.summarizeWithGemini(
        this.currentFileContent,
        this.el.length.value
      );
      this.displaySummary(summary);
      this.showStatus("Summary ready!", "success");
    } catch (err) {
      console.error(err);
      this.showStatus(
        "Error: " + (err.message || "Something went wrong"),
        "error"
      );
    } finally {
      this.setLoadingState(false);
    }
  }

  async summarizeWithGemini(text, length) {
    const prompts = {
      short: `Summarize the following document in a short form.
Rules:
- Write exactly 10 to 20 complete sentences.
- Total word count must be between 100 and 200 words.
- Do not use bullet points, titles, or headings.
- Do not exceed 20 sentences or 200 words.
- Cover the main ideas concisely but completely.

Document text:`,

      medium: `Summarize the following document in a medium-length detailed form.
Rules:
- Write exactly 50 to 60 complete sentences.
- Total word count must be between 500 and 600 words.
- Use only paragraphs (no bullet points, no headings, no numbering).
- Provide good depth while covering all important sections.
- Do not go below 50 sentences or above 60 sentences.

Document text:`,

      long: `Summarize the following document in a long, very detailed form.
Rules:
- Write a comprehensive summary with total word count between 800 and 1000 words.
- Use multiple detailed paragraphs (as many as needed).
- Each paragraph should be substantial and well-developed.
- Cover in depth: key points, methodology, findings, results, discussions, and conclusions.
- Do not use bullet points, numbering, or headings.
- Aim for thorough understanding of the entire document.

Document text:`,
    };

    const maxTokens = { short: 5000, medium: 13000, long: 50000 };

    const truncatedText = text.substring(0, 900000);

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1/models/gemini-2.5-flash:generateContent?key=${this.MY_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: prompts[length] + "\n\n" + truncatedText,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: maxTokens[length],
            topP: 0.95,
          },
          safetySettings: [
            {
              category: "HARM_CATEGORY_HARASSMENT",
              threshold: "BLOCK_ONLY_HIGH",
            },
            {
              category: "HARM_CATEGORY_HATE_SPEECH",
              threshold: "BLOCK_ONLY_HIGH",
            },
            {
              category: "HARM_CATEGORY_SEXUALLY_EXPLICIT",
              threshold: "BLOCK_ONLY_HIGH",
            },
            {
              category: "HARM_CATEGORY_DANGEROUS_CONTENT",
              threshold: "BLOCK_ONLY_HIGH",
            },
          ],
        }),
      }
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(
        errorData.error?.message || `Server error: ${response.status}`
      );
    }

    const data = await response.json();
    return (
      data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
      "Failed to generate summary."
    );
  }

  setLoadingState(loading) {
    this.el.btnText.style.display = loading ? "none" : "inline";
    this.el.loader.style.display = loading ? "inline" : "none";
    this.el.summarizeBtn.disabled = loading;
  }

  displaySummary(text) {
    this.el.content.textContent = text;
    this.el.result.style.display = "block";
    setTimeout(
      () => this.el.result.scrollIntoView({ behavior: "smooth" }),
      100
    );
  }

  async copyToClipboard() {
    try {
      await navigator.clipboard.writeText(this.el.content.textContent);
      this.showStatus("Copied to clipboard!", "success");
    } catch {
      this.showStatus("Failed to copy.", "error");
    }
  }

  downloadSummary() {
    const blob = new Blob([this.el.content.textContent], {
      type: "text/plain",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `summary_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    this.showStatus("Summary downloaded!", "success");
  }

  showStatus(message, type = "info") {
    this.el.status.textContent = message;
    this.el.status.className = `status-message ${type}`;
    this.el.status.style.display = "block";

    if (type !== "error") {
      setTimeout(() => (this.el.status.style.display = "none"), 5000);
    }
  }

  hideStatus() {
    this.el.status.style.display = "none";
  }
}

// Initialize the app
window.addEventListener("load", () => {
  if (typeof pdfjsLib !== "undefined") {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }
  new DocumentSummarizer();
});
