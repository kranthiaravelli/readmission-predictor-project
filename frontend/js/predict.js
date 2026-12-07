
const API_URL = window.location.origin;

// const params = new URLSearchParams(window.location.search);
// const analysisId = params.get("id");

function formatDate(dateValue) {

    if (!dateValue) return "N/A";

    const date = new Date(dateValue);

    if (isNaN(date.getTime())) return "N/A";

    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    });

}

function updateElement(id, value) {
    const element = document.getElementById(id);

    if(element) {
        element.textContent = 
            value === null || value === undefined || value === "" ? "Not available" : value;
    }
}

async function downloadResult(analysisId) {

    try {

        const response = await fetch(
            `${API_URL}/analysis/${analysisId}/download`, {
                credentials: "include"
            }
        );

        if (!response.ok) {

            const error = await response.json();

            throw new Error(
                error.detail || "Unable to download report"
            );
        }

        const pdfBlob = await response.blob();

        const downloadURL = URL.createObjectURL(pdfBlob);

        const link = document.createElement("a");

        link.href = downloadURL;
        link.download = `HosPred_Analysis_${analysisId}.pdf`;

        document.body.appendChild(link);

        link.click();

        link.remove();

        setTimeout(() => {
            URL.revokeObjectURL(downloadURL);
        }, 1000);

    } catch (error) {

        console.error("PDF Download Error:", error);

        alert(error.message);
    }
}

// ==========================================
// 1. LOAD PREDICTION HISTORY
// ==========================================

async function loadPredictionHistory() {

    const table = document.getElementById("prediction-table");

    try {

        const response = await fetch(`${API_URL}/history`, {
            credentials: "include"
        });

        if (!response.ok) {
            throw new Error("Unable to load prediction history");
        }

        const history = await response.json();

        // Clear existing table rows
        table.innerHTML = "";

        // Handle empty history
        if (history.length === 0) {

            table.innerHTML = `
                <tr>
                    <td colspan="10">Your analyses will appear here.</td>
                </tr>
            `;

            return;
        }

        // Append each analysis to the dashboard
        history.forEach((record, index) => {

            const row = document.createElement("tr");
            row.dataset.originalIndex = index;

            row.dataset.probability = record.readmission_percentage;

            const predictionStatus = String(record.prediction_label).toLowerCase();

            row.dataset.status =
                predictionStatus.includes("no") ||
                predictionStatus.includes("not") ||
                predictionStatus.includes("negative")
                    ? "not-predicted"
                    : "predicted";

            console.log(
                "Analysis ID:", record.id,
                "Privacy:", record.is_private,
                "Type:", typeof record.is_private
            );

            row.innerHTML = `
                <td>${index + 1}</td>
                <td class="analysis-name-cell">
                    ${escapeHTML(record.analysis_name || `Analysis #${record.id}`)}
                </td>
                <td class="name">${escapeHTML(record.patient_name)} ${Date.now() - new Date(record.created_at).getTime() < 5 * 60 * 1000 ? '<span class="new">New</span>' : ''}</td>
                <td>${escapeHTML(record.patient_age)}</td>
                <td>${escapeHTML(record.patient_gender)}</td>
                <td>${record.readmission_percentage}%</td>
                <td>${escapeHTML(record.prediction_label)}</td>
                <td>${escapeHTML(formatDate(record.created_at))}</td>
                <td>
                    ${
                        Number(record.is_private) == 1
                            ? `<svg title="Private Analysis" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="gray"><path d="M6,22q-0.82,0-1.41-0.59T4,20V10Q4,9.17 4.59,8.59T6,8H7V6Q7,3.92 8.46,2.46T12,1t3.54,1.46T17,6V8h1q0.82,0 1.41,0.59T20,10V20q0,0.82-0.59,1.41T18,22H6Zm0-2H18V10H6V20Zm7.41-3.59Q14,15.83 14,15t-0.59-1.41T12,13t-1.41,0.59Q10,14.18 10,15t0.59,1.41T12,17t1.41-0.59ZM9,8h6V6q0-1.25-0.88-2.13T12,3T9.88,3.88T9,6V8ZM6,20V10V20Z"/></svg>`
                            : `<svg title="Public Analysis" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="gray"><path d="M8.1,21.21q-1.82-0.79-3.17-2.14Q3.58,17.73 2.79,15.9T2,12Q2,9.92 2.79,8.1Q3.58,6.27 4.93,4.93Q6.28,3.57 8.1,2.79Q9.93,2 12,2t3.9,0.79t3.17,2.14q1.35,1.35 2.14,3.17Q22,9.92 22,12t-0.79,3.9t-2.14,3.17q-1.35,1.35-3.17,2.14T12,22q-2.07,0-3.9-0.79ZM11,19.95V18q-0.82,0-1.41-0.59T9,16V15L4.2,10.2q-0.08,0.45-0.14,0.9T4,12q0,3.03 1.99,5.3T11,19.95Zm6.9-2.55q1.02-1.13 1.56-2.51T20,12q0-2.45-1.36-4.48Q17.28,5.5 15,4.6V5q0,0.82-0.59,1.41T13,7H11V9q0,0.42-0.29,0.71T10,10H8v2h6q0.43,0 0.71,0.29T15,13v3h1q0.65,0 1.18,0.39T17.9,17.4Z"/></svg>`
                    }
                </td>
                <td>
                    <div class="action-group">

                        <button
                            class="view-button"
                            data-analysis-id="${record.id}">
                            View Analysis
                        </button>

                        <button
                            class="dropdown-toggle"
                            aria-label="More actions"
                            aria-expanded="false"
                            data-analysis-id="${record.id}">
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="15px" width="15px" fill="currentColor"><path d="M12,15.38l-6-6l1.4-1.4L12,12.55l4.6-4.58L18,9.38l-6,6Z"/></svg>
                        </button>

                        <div class="action-dropdown">

                            <button
                                class="analysis-link-button"
                                data-analysis-id="${record.id}"
                                data-is-private="${Number(record.is_private) === 1}">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="currentColor"><path d="M7.95,21q-2.05,0-3.5-1.45T3,16.05q0-1 0.38-1.9t1.08-1.6L7.8,9.23l1.4,1.4L5.85,13.98Q5.43,14.4 5.21,14.94T5,16.05q0,1.22 0.86,2.09T7.95,19q0.58,0 1.13-0.21t0.97-0.64l3.32-3.35l1.43,1.43l-3.35,3.32q-0.7,0.7-1.6,1.07T7.95,21Zm1.98-5.5L8.5,14.08L14.08,8.5L15.5,9.92L9.93,15.5Zm6.27-0.7l-1.4-1.42l3.35-3.33q0.42-0.42 0.63-0.95T18.98,8q0-1.25-0.85-2.13Q17.28,5 16.03,5q-0.58,0-1.11,0.21q-0.54,0.21-0.96,0.64L10.63,9.2L9.2,7.8l3.35-3.35q0.7-0.7 1.6-1.07T16.05,3q2.05,0 3.49,1.45t1.44,3.52q0,0.98-0.36,1.88t-1.06,1.6L16.2,14.8Z"/></svg>
                                Analysis Link
                            </button>
                            <button
                                class="rename-button"
                                data-analysis-id="${record.id}"
                                data-analysis-name="${escapeHTML(record.analysis_name || `Analysis #${record.id}`)}">

                                <svg xmlns="http://www.w3.org/2000/svg"
                                    viewBox="0 0 24 24"
                                    height="18px"
                                    width="18px"
                                    fill="currentColor">
                                    <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
                                </svg>

                                Rename Analysis
                            </button>
                            <button
                                class="download-button"
                                data-analysis-id="${record.id}">
                                ${

                                    Number(record.is_private) == 1 ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="currentColor"><path d="M6,22q-0.82,0-1.41-0.59T4,20V10Q4,9.17 4.59,8.59T6,8H7V6Q7,3.92 8.46,2.46T12,1t3.54,1.46T17,6V8h1q0.82,0 1.41,0.59T20,10V20q0,0.82-0.59,1.41T18,22H6Zm0-2H18V10H6V20Zm7.41-3.59Q14,15.83 14,15t-0.59-1.41T12,13t-1.41,0.59Q10,14.18 10,15t0.59,1.41T12,17t1.41-0.59ZM9,8h6V6q0-1.25-0.88-2.13T12,3T9.88,3.88T9,6V8ZM6,20V10V20Z"/></svg>`: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="currentColor"><path d="M18,21l4-4l-1.4-1.4L19,17.2V13.02H17V17.2l-1.6-1.6L14,17l4,4Zm-4,3V22h8v2H14ZM6,20q-0.82,0-1.41-0.59T4,18V4Q4,3.17 4.59,2.59T6,2h7l6,6v3.02H17V9H12V4H6V18h6v2H6Zm0-2V11.02V9V4V18Z"/></svg>`

                                }
                                Download Report
                            </button>
                            <button
                                class="delete-button"
                                data-analysis-id="${record.id}">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="currentColor"><path d="M7,21q-0.82,0-1.41-0.59T5,19V6H4V4H9V3h6V4h5V6H19V19q0,0.82-0.59,1.41T17,21H7ZM17,6H7V19H17V6ZM9,17h2V8H9v9Zm4,0h2V8H13v9ZM7,6V19V6Z"/></svg>
                                Delete Analysis
                            </button>

                        </div>

                    </div>
                </td>
            `;

            table.appendChild(row);

            const newTag = row.querySelector(".new");

            if (newTag) {

                const elapsedTime = Date.now() - new Date(record.created_at).getTime();

                const remainingTime = (5 * 60 * 1000) - elapsedTime;

                setTimeout(() => {
                    newTag.classList.add("hide");
                }, remainingTime);

            }

            const totalAnalysis = document.querySelector("#history-table tbody").children.length;

            document.getElementById("total-records").textContent = totalAnalysis;

            loadAnalysisStats();

        });

    } catch (error) {

        console.error("Dashboard error:", error);

        table.innerHTML = `
            <tr>
                <td colspan="8">Unable to load analysis history.</td>
            </tr>
        `;

    }
}


// ==========================================
// 2. FORMAT DATE
// ==========================================

// function formatDate(dateValue) {

//     if (!dateValue) return "N/A";

//     const date = new Date(dateValue);

//     if (Number.isNaN(date.getTime())) return "N/A";

//     return date.toLocaleString();
// }


// ==========================================
// 3. PREVENT HTML INJECTION
// ==========================================

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);

}

// ==========================================
// 4. RENAME ANALYSIS DIALOG
// ==========================================

// Store the currently selected analysis
let selectedAnalysisId = null;

// Get dialog elements
const renameOverlay = document.getElementById("rename-overlay");
const renameForm = document.getElementById("rename-form");
const renameInput = document.getElementById("analysis-name-input");

const closeRenameButton = document.getElementById("close-rename");
const cancelRenameButton = document.getElementById("cancel-rename");
const saveRenameButton = document.getElementById("save-rename");


// Open the dialog
function openRenameDialog(analysisId, currentName) {

    selectedAnalysisId = analysisId;

    renameInput.value = currentName;

    renameOverlay.classList.add("active");

    renameInput.focus();
}


// Close the dialog
function closeRenameDialog() {

    renameOverlay.classList.remove("active");

    renameForm.reset();

    selectedAnalysisId = null;

}


// Close using buttons
closeRenameButton.addEventListener("click", closeRenameDialog);

cancelRenameButton.addEventListener("click", closeRenameDialog);


// Close when clicking outside the dialog
renameOverlay.addEventListener("click", event => {

    if (event.target === renameOverlay) {
        closeRenameDialog();
    }

});


// Close using Escape
document.addEventListener("keydown", event => {

    if (
        event.key === "Escape" &&
        renameOverlay.classList.contains("active")
    ) {
        closeRenameDialog();
    }

});


// Save renamed analysis
renameForm.addEventListener("submit", async event => {

    event.preventDefault();

    if (!selectedAnalysisId) return;

    const newName = renameInput.value.trim();

    if (!newName) {
        alert("Please enter an analysis name.");
        return;
    }

    if (newName.length > 150) {
        alert("Analysis name cannot exceed 150 characters.");
        return;
    }

    saveRenameButton.disabled = true;
    saveRenameButton.textContent = "Saving...";

    try {

        const response = await fetch(
            `${API_URL}/analysis/${encodeURIComponent(selectedAnalysisId)}/name`,
            {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    analysis_name: newName
                })
            }
        );

        const result = await response.json();

        // Handle password verification
        if (response.status === 401) {

            window.location.href =
                `/verify?id=${encodeURIComponent(selectedAnalysisId)}`;

            return;
        }

        if (!response.ok) {
            throw new Error(
                result.detail || "Unable to rename analysis."
            );
        }

        // Update the corresponding dashboard row
        const row = document.querySelector(
            `.rename-button[data-analysis-id="${CSS.escape(String(selectedAnalysisId))}"]`
        )?.closest("tr");

        if (row) {

            const nameCell = row.querySelector(".analysis-name-cell");

            if (nameCell) {
                nameCell.textContent = result.analysis_name || newName;
            }

            const renameButton = row.querySelector(".rename-button");

            if (renameButton) {
                renameButton.dataset.analysisName =
                    result.analysis_name || newName;
            }

        }

        closeRenameDialog();

        alert("Analysis renamed successfully!");

    } catch (error) {

        console.error("Rename error:", error);

        alert(error.message);

    } finally {

        saveRenameButton.disabled = false;
        saveRenameButton.textContent = "Save Changes";

    }

});


// ==========================================
// 5. NEW ANALYSIS BUTTON
// ==========================================

// document.getElementById("new-analysis").addEventListener("click", () => {

//     window.location.href = "/predict";

// });


// ==========================================
// 6. LOAD DASHBOARD
// ==========================================

loadPredictionHistory();


// ==========================================
// 7. DASHBOARD ACTIONS
// ==========================================

document.getElementById("prediction-table").addEventListener("click", async (event) => {
    
    const renameButton = event.target.closest(".rename-button");

    const viewButton = event.target.closest(".view-button");

    const downloadBtn = event.target.closest(".download-button");

    const copyLinkBtn = event.target.closest(".analysis-link-button");

    // Copy analysis page link
    // Copy analysis page link
    // Copy analysis page link
    if (copyLinkBtn) {

        const analysisId = copyLinkBtn.dataset.analysisId;
        const isPrivate = copyLinkBtn.dataset.isPrivate === "true";

        // Select the appropriate destination
        const pagePath = isPrivate
            ? "/verify"
            : "/analysis-result";

        const analysisURL =
            `${window.location.origin}${pagePath}?id=${encodeURIComponent(analysisId)}`;

        const originalContent = copyLinkBtn.innerHTML;

        try {

            await navigator.clipboard.writeText(analysisURL);

            copyLinkBtn.innerHTML = `
                <svg xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    height="20px"
                    width="20px"
                    fill="var(--google-blue-2)">
                    <path d="M9.55,18l-5.7-5.7l1.43-1.42l4.28,4.28l9.18-9.18L20.15,7.4L9.55,18Z"/>
                </svg>
                Link Copied
            `;

            copyLinkBtn.style.color = "var(--google-blue-2)";

        } catch (error) {

            console.error("Copy link error:", error);

            alert("Unable to copy the analysis link.");

        }

        setTimeout(() => {
            copyLinkBtn.innerHTML = originalContent;
            copyLinkBtn.style.color = "";
        }, 6000);

        return;
    }

    // Download selected analysis
    if (downloadBtn) {
        const analysisId = downloadBtn.dataset.analysisId;

        downloadResult(analysisId);
        return;
    }

    if (viewButton) {

        const analysisId = viewButton.dataset.analysisId;

        window.location.href =
            `/analysis-result?id=${encodeURIComponent(analysisId)}`;

        return;
    }

    // Open Rename Analysis dialog
    if (renameButton) {

        const analysisId = renameButton.dataset.analysisId;

        const currentName = renameButton.dataset.analysisName;

        // Close the dropdown
        const dropdown = renameButton
            .closest(".action-dropdown");

        dropdown.classList.remove("show");

        const dropdownToggle = renameButton
            .closest(".action-group")
            .querySelector(".dropdown-toggle");

        dropdownToggle.setAttribute("aria-expanded", "false");

        // Open the existing rename dialog
        openRenameDialog(analysisId, currentName);

        return;
    }

    const dropdownButton = event.target.closest(".dropdown-toggle");

    const deleteButton = event.target.closest(".delete-button");

    // Open / Close dropdown
    if (dropdownButton) {

        const currentDropdown = dropdownButton
            .parentElement
            .querySelector(".action-dropdown");

        // Close other dropdowns
        document.querySelectorAll(".action-dropdown").forEach(dropdown => {
            if (dropdown !== currentDropdown) {
                dropdown.classList.remove("show");
            }
        });

        document.querySelectorAll(".dropdown-toggle").forEach(button => {
            if (button !== dropdownButton) {
                button.setAttribute("aria-expanded", "false");
            }
        });

        // Toggle current dropdown
        currentDropdown.classList.toggle("show");

        dropdownButton.setAttribute(
            "aria-expanded",
            String(currentDropdown.classList.contains("show"))
        );

        return;
    }

    // Delete selected analysis
    if (deleteButton) {

        const analysisId = deleteButton.dataset.analysisId;

        const confirmed = confirm(
            `Are you sure you want to delete Analysis #${analysisId}?\n\nThis action cannot be undone.`
        );

        if (!confirmed) return;

        try {

            const response = await fetch(
                `${API_URL}/history/${analysisId}`,
                {
                    method: "DELETE",
                    credentials: "include"
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.detail || "Deletion failed");
            }

            alert("Analysis deleted successfully!");

            // Reload dashboard records
            loadPredictionHistory();

        } catch (error) {

            console.error("Delete error:", error);

            alert(error.message);

        }

    }

});


// Close dropdown when clicking outside
document.addEventListener("click", event => {

    if (event.target.closest(".action-group")) return;

    document.querySelectorAll(".action-dropdown").forEach(dropdown => {
        dropdown.classList.remove("show");
    });

    document.querySelectorAll(".dropdown-toggle").forEach(button => {
        button.setAttribute("aria-expanded", "false");
    });

});

async function loadAnalysisStats() {

    const response = await fetch(`${API_URL}/analysis-stats`, {
        credentials: "include"
    });

    const data = await response.json();

    // document.getElementById("total-analyses").textContent = data.total_analyses;
    document.getElementById("predicted-count").textContent = data.predicted_count;
    document.getElementById("not-predicted-count").textContent = data.not_predicted_count;
}

// ==========================================
// 8. SEARCH AND FILTER PATIENTS
// ==========================================

const searchPatientsInput = document.getElementById("search-patients");
const filterButton = document.getElementById("filter");
const filterDropdown = document.getElementById("filter-dropdown");
const predictionTable = document.getElementById("prediction-table");

let currentFilter = "date-created";


// Toggle dropdown
filterButton.addEventListener("click", () => {

    filterButton.classList.remove("selected");
    filterDropdown.classList.toggle("show");

});


// Close dropdown when clicking outside
document.addEventListener("click", event => {

    if (!event.target.closest(".filter-container")) {
        // filterButton.classList.toggle("selected");
        filterDropdown.classList.remove("show");
    }

});


// Select filter option
filterDropdown.addEventListener("click", event => {

    const button = event.target.closest("[data-filter]");

    if (!button) return;

    const selectedFilter = button.dataset.filter;

    if (selectedFilter === "clear") {

        currentFilter = "date-created";
        searchPatientsInput.value = "";

    } else {

        currentFilter = selectedFilter;

    }

    filterButton.classList.remove("selected");
    filterDropdown.classList.remove("show");

    applyFilters();

});


// Search patients
searchPatientsInput.addEventListener("input", () => {

    applyFilters();

});


// Main filtering function
function applyFilters() {

    const searchValue = searchPatientsInput.value.toLowerCase().trim();

    const rows = Array.from(
        predictionTable.querySelectorAll("tr")
    ).filter(row => row.id !== "no-search-results" &&
                    !row.querySelector("td[colspan]"));


    // Search and filter
    let filteredRows = rows.filter(row => {

        const patientData = row.textContent.toLowerCase();

        const matchesSearch = patientData.includes(searchValue);

        const status = row.dataset.status;

        let matchesFilter = true;

        if (currentFilter === "predicted") {
            matchesFilter = status === "predicted";
        }

        else if (currentFilter === "not-predicted") {
            matchesFilter = status === "not-predicted";
        }

        return matchesSearch && matchesFilter;

    });


    // Sort by probability
    if (currentFilter === "ascending") {

        filteredRows.sort((a, b) =>
            Number(a.dataset.probability) - Number(b.dataset.probability)
        );

    }

    else if (currentFilter === "descending") {

        filteredRows.sort((a, b) =>
            Number(b.dataset.probability) - Number(a.dataset.probability)
        );

    }

    // Restore date-created order
    else {

        filteredRows.sort((a, b) =>
            Number(a.dataset.originalIndex) - Number(b.dataset.originalIndex)
        );

    }


    // Remove previous no-results message
    document.getElementById("no-search-results")?.remove();


    // Hide all original rows
    rows.forEach(row => {
        row.style.display = "none";
    });


    // Append matching rows in the correct order
    filteredRows.forEach((row, index) => {

        row.style.display = "";

        row.cells[0].textContent = index + 1;

        predictionTable.appendChild(row);

    });


    // Show empty message
    if (filteredRows.length === 0) {

        const noResultsRow = document.createElement("tr");

        noResultsRow.id = "no-search-results";

        noResultsRow.innerHTML = `
            <td colspan="10" style="text-align: center;">
                No matching patients found.
            </td>
        `;

        predictionTable.appendChild(noResultsRow);

    }

}


// ==========================================
// REUSABLE LOADER CONTROLLER
// ==========================================

const Loader = {

    showPage(message = "Loading...") {

        const loader = document.getElementById("global-loader");

        if (!loader) return;

        loader.querySelector(".loader-message").textContent = message;

        loader.hidden = false;
    },

    hidePage() {

        const loader = document.getElementById("global-loader");

        if (!loader) return;

        loader.hidden = true;
    },

    showInline(button, message = "Loading...") {

        if (!button) return;

        button.disabled = true;

        button.dataset.originalContent = button.innerHTML;

        button.innerHTML = `
            <span class="inline-loader">
                <span class="loader-spinner"></span>
                ${message}
            </span>
        `;
    },

    hideInline(button) {

        if (!button) return;

        button.disabled = false;

        if (button.dataset.originalContent !== undefined) {
            button.innerHTML = button.dataset.originalContent;
            delete button.dataset.originalContent;
        }
    },

    showSection(container, message = "Loading...") {

        if (!container) return;

        container.innerHTML = `
            <div class="section-loader">
                <span class="loader-spinner"></span>
                <span>${escapeHTML(message)}</span>
            </div>
        `;
    }

};
