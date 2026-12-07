
const API_URL = window.location.origin;

let selectedAnalysisId = null;

// ==========================================
// TASK 1: GET HTML ELEMENTS AND SEARCH ANALYSES
// ==========================================

const searchInput = document.getElementById("search-analyses");
const searchButton = document.getElementById("search-analysis-btn");

const searchLoading = document.getElementById("search-analysis-loading");
const searchOutput = document.getElementById("search-analysis-output");

const understandSection = document.getElementById("open-explain");
const understandDisclaimer = document.getElementById("understand-disclaimer");

const explanationLoading = document.getElementById("explanation-loading");
const explanationError = document.getElementById("explanation-error");
const explanationResult = document.getElementById("explanation-result");

const retryButton = document.getElementById("retry-explanation");


// Search analyses when the button is clicked
searchButton.addEventListener("click", searchAnalyses);


// Also support pressing Enter
searchInput.addEventListener("keydown", (event) => {

    if (event.key === "Enter") {
        searchAnalyses();
    }

});

searchInput.addEventListener("input", () => {

    if (!searchInput.value.trim()) {

        searchLoading.style.display = "none";
        searchOutput.style.display = "none";

    }
});

async function searchAnalyses() {

    const query = searchInput.value.trim();

    // Hide everything when the search field is empty
    if (!query) {

        searchLoading.style.display = "none";
        searchOutput.style.display = "none";

        return;
    }

    // Show loading and hide previous results
    searchLoading.style.display = "flex";
    searchOutput.style.display = "none";

    searchOutput.innerHTML = "";

    searchButton.disabled = true;

    try {

        const response = await fetch(
            `${API_URL}/search-analyses?q=${encodeURIComponent(query)}`,
            {
                method: "GET",
                credentials: "include"
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Unable to search analyses.");
        }

        const analyses = Array.isArray(data)
            ? data
            : data.results || data.analyses || [];

        displaySearchResults(analyses);

        // Show search results after processing
        searchOutput.style.display = "flex";

    } catch (error) {

        searchOutput.innerHTML = `
            <div class="empty-analysis-state">
                <h3>Search Failed</h3>
                <p>${escapeHTML(error.message)}</p>
            </div>
        `;

        searchOutput.style.display = "block";

    } finally {

        searchLoading.style.display = "none";
        searchButton.disabled = false;

    }

}


// Display matching analyses
function displaySearchResults(analyses) {

    searchOutput.innerHTML = "";

    if (!analyses.length) {

        searchOutput.innerHTML = `
            <div class="empty-analysis-state">
                <h3>No Analyses Found</h3>
                <p>We couldn't find any matching analyses. Try another name or Analysis ID.</p>
                <a href="/predict">
                    <button class="primary-button">Create New Analysis</button>
                </a>
            </div>
        `;

        return;
    }

    analyses.forEach((analysis) => {

        const card = document.createElement("div");
        card.className = "search-analysis-result-card";

        const heading = document.createElement("div");
        heading.className = "search-analysis-result-head";

        const title = document.createElement("h3");
        title.textContent = analysis.analysis_name || `Analysis #${analysis.id}`;

        const status = document.createElement("span");
        status.textContent = analysis.prediction_label || "Analysis Available";

        heading.append(title, status);

        const body = document.createElement("div");
        body.className = "search-analysis-result-body";

        const patient = document.createElement("p");
        patient.textContent = `Patient: ${analysis.patient_name || "Not provided"}`;

        const analysisId = document.createElement("p");
        analysisId.textContent = `Analysis ID: ${analysis.id}`;

        const percentage = document.createElement("p");
        percentage.className = "percentage-pred";
        percentage.textContent =
            `Readmission Estimate: ${analysis.readmission_percentage ?? "N/A"}%`;

        const date = document.createElement("p");
        date.textContent = `Created: ${formatDate(analysis.created_at)}`;

        body.append(patient, analysisId, percentage, date);

        const understandButton = document.createElement("button");
        understandButton.className = "primary-button";
        understandButton.textContent = "Understand This Analysis";

        understandButton.addEventListener("click", () => {
            generateExplanation(analysis.id);
        });

        card.append(heading, body, understandButton);

        searchOutput.appendChild(card);

    });

}


// Small helper to prevent HTML injection in error messages
function escapeHTML(value) {

    return String(value).replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);

}


// Format the database date
function formatDate(value) {

    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });

}


// ==========================================
// TASK 2: GENERATE OR RETRIEVE EXPLANATION
// ==========================================

async function generateExplanation(analysisId) {

    selectedAnalysisId = analysisId;

    // Reveal the explanation section
    understandSection.style.display = "block";
    understandDisclaimer.style.display = "block";

    // Reset previous states
    explanationLoading.style.display = "flex";
    explanationError.style.display = "none";
    explanationResult.style.display = "none";

    // Scroll to explanation section
    understandSection.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

    try {

        const response = await fetch(
            `${API_URL}/generate-explanation`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                credentials: "include",

                body: JSON.stringify({
                    analysis_id: analysisId
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Unable to generate explanation.");
        }

        if (!data.explanation) {
            throw new Error("The server returned an empty explanation.");
        }

        displayExplanation(data.explanation);

        explanationLoading.style.display = "none";
        explanationResult.style.display = "block";

    } catch (error) {

        explanationLoading.style.display = "none";
        explanationError.style.display = "block";

        document.getElementById("error-message").textContent =
            error.message;

    }

}


// ==========================================
// TASK 3: DISPLAY THE SIX EXPLANATION SECTIONS
// ==========================================



function displayExplanation(explanation) {

    const sections = {
        "result-summary": explanation.result_summary,
        "result-interpretation": explanation.result_interpretation,
        "contributing-factors": explanation.contributing_factors,
        "clinical-context": explanation.clinical_context,
        "result-limitations": explanation.result_limitations,
        "recommended-next-steps": explanation.recommended_next_steps
    };

    // Convert supported Markdown formatting into safe HTML
    function formatText(text) {

        // Escape HTML to prevent HTML injection
        let safeText = String(text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");

        // Bold text
        safeText = safeText.replace(
            /\*\*(.*?)\*\*/g,
            "<strong>$1</strong>"
        );

        // Italic text
        safeText = safeText.replace(
            /\*(.*?)\*/g,
            "<em>$1</em>"
        );

        return safeText;
    }

    for (const [elementId, content] of Object.entries(sections)) {

        const element = document.getElementById(elementId);

        if (!element) continue;

        if (!content || typeof content !== "string") {
            element.textContent = "No explanation available.";
            continue;
        }

        const lines = content.trim().split(/\r?\n/);

        let html = "";
        let paragraph = [];
        let listItems = [];
        let listType = null;

        function closeParagraph() {

            if (paragraph.length) {
                html += `<p>${formatText(paragraph.join(" "))}</p>`;
                paragraph = [];
            }
        }

        function closeList() {

            if (listItems.length) {

                html += `<${listType}>`;

                listItems.forEach(item => {
                    html += `<li>${formatText(item)}</li>`;
                });

                html += `</${listType}>`;

                listItems = [];
                listType = null;
            }
        }

        lines.forEach(line => {

            const trimmed = line.trim();

            // Empty line: finish the current paragraph or list
            if (!trimmed) {
                closeParagraph();
                closeList();
                return;
            }

            // Markdown subheading
            if (/^#{1,4}\s+/.test(trimmed)) {

                closeParagraph();
                closeList();

                const heading = trimmed.replace(/^#{1,4}\s+/, "");

                html += `<h4>${formatText(heading)}</h4>`;

                return;
            }

            // Bullet list
            if (/^[-*]\s+/.test(trimmed)) {

                closeParagraph();

                if (listType !== "ul") {
                    closeList();
                    listType = "ul";
                }

                listItems.push(trimmed.replace(/^[-*]\s+/, ""));

                return;
            }

            // Numbered list
            if (/^\d+[.)]\s+/.test(trimmed)) {

                closeParagraph();

                if (listType !== "ol") {
                    closeList();
                    listType = "ol";
                }

                listItems.push(trimmed.replace(/^\d+[.)]\s+/, ""));

                return;
            }

            // Normal paragraph text
            closeList();
            paragraph.push(trimmed);

        });

        // Finish remaining content
        closeParagraph();
        closeList();

        element.innerHTML = html || "<p>No explanation available.</p>";
    }
}




// Retry explanation generation
retryButton.addEventListener("click", () => {

    if (selectedAnalysisId !== null) {
        generateExplanation(selectedAnalysisId);
    }

});

// ==========================================
// AUTOMATIC ANALYSIS EXPLANATION
// ==========================================

const params = new URLSearchParams(window.location.search);

const analysisId = params.get("id");

if (analysisId) {

    // Hide search interface when opening a specific analysis
    searchLoading.style.display = "none";
    searchOutput.style.display = "none";

    generateExplanation(analysisId);

} else {

    // No analysis selected: keep explanation section hidden
    understandSection.style.display = "none";
    understandDisclaimer.style.display = "none";

}