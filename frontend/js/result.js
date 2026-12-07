const API_URL = window.location.origin;

// ==========================================
// PREDICTION PROBABILITY CHART
// ==========================================

let contributionChart = null;
let predictionChart = null;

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

const centerPercentagePlugin = {
    id: "centerPercentage",

    afterDraw(chart) {

        const { ctx, chartArea } = chart;

        if (!chartArea) return;

        const percentage = chart.data.datasets[0].data[0];

        const centerX = (chartArea.left + chartArea.right) / 2;
        const centerY = (chartArea.top + chartArea.bottom) / 2;

        ctx.save();

        ctx.font = "bold 30px Google Sans";
        ctx.fillStyle = chart.data.datasets[0].backgroundColor[0];
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        ctx.fillText(
            `${Number(percentage).toFixed(2)}%`,
            centerX,
            centerY
        );

        ctx.restore();
    }
};

// ==========================================
// DOCTOR RECOMMENDATIONS
// ==========================================

const recoContainer = document.getElementById("reco-cards");

async function loadDoctorRecommendations(percentage, patientData) {

    if (!recoContainer) return;

    try {

        const response = await fetch("/static/data/doctors.json");

        if (!response.ok) {
            throw new Error("Unable to load doctor information.");
        }

        // const doctors = await response.json();

        const providers = await response.json();

        const patientConditions = ["diabetes"];

        const matchedProviders = providers.filter(provider => {

            return Array.isArray(provider.conditions) &&
                provider.conditions.some(condition =>
                    patientConditions.includes(condition)
                );

        });

        let recommendLimit = 2;

        if(percentage > 80) {
            recommendLimit = 4;
        } else if (percentage > 50) {
            recommendLimit = 3;
        }

        const shuffledProviders = shuffleProviders(matchedProviders);

        // Display all matching providers
        const selectedProviders =
            shuffledProviders.slice(0, recommendLimit);

        console.log("Patient Probability:", percentage);
        console.log("Patient Conditions:", patientConditions);
        console.log("Recommendation Limit:", recommendLimit);
        console.log("Selected Providers:", selectedProviders);


        renderDoctorCards(selectedProviders);

    } catch (error) {

        console.error("Doctor recommendation error:", error);

        recoContainer.innerHTML =
            "<p>Doctor recommendations are currently unavailable.</p>";

    }
}

function shuffleProviders(providers) {
    const shuffled = [...providers];

    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled;
}

function renderDoctorCards(doctors) {

    recoContainer.innerHTML = "";

    const selectedDoctors = doctors;

    if (selectedDoctors.length < 1) {
        recoContainer.innerHTML =
            "<p>Suitable verified recommendations are currently unavailable.</p>";

        return;
    }

    selectedDoctors.forEach(doctor => {

        const card = document.createElement("div");

        card.className = "reco-card";

        card.innerHTML = `
            <div class="top">

                <div class="logo-docname">
                    <div>
                        <img src="/static/assets/doctor-svgrepo-com.svg"
                             alt="Doctor Logo">
                    </div>

                    <div>
                        <h3>${escapeHTML(doctor.name)} <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="var(--primary)"><path d="M10.95,15.55L16.6,9.9L15.18,8.48L10.95,12.7l-2.1-2.1L7.43,12.02l3.53,3.53ZM12,22q-3.47-0.88-5.74-3.99T4,11.1V5l8-3l8,3v6.1q0,3.8-2.26,6.91T12,22Zm0-2.1q2.6-0.82 4.3-3.3T18,11.1V6.38L12,4.13L6,6.38V11.1q0,3.03 1.7,5.5T12,19.9ZM12,12Z"/></svg></h3>
                        <p>
                            ${escapeHTML(doctor.qualification)} <br> 
                        </p>
                        <p>Speciality in ${escapeHTML(doctor.specialty)}</p>
                    </div>
                </div>

                <div class="buttons-doc">
                    <button class="secondary-button copy-contact">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="currentColor"><path d="M9,18q-0.82,0-1.41-0.59T7,16V4Q7,3.17 7.59,2.59T9,2h9q0.82,0 1.41,0.59T20,4V16q0,0.82-0.59,1.41T18,18H9Zm0-2h9V4H9V16ZM5,22q-0.83,0-1.41-0.59T3,20V6H5V20H16v2H5Zm4-6V4V16Z"/></svg>Phone
                    </button>

                    ${doctor.website ? `<button class="primary-button visit-site">
                        Appointment<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="currentColor"><path d="M5.4,20L4,18.6L15.6,7H9V5H19V15H17V8.4L5.4,20Z"/></svg>
                    </button>`:``}
                </div>

            </div>

            <div class="doc-info">

                <span>${escapeHTML(doctor.hospital) || "Hospital"}</span>

                <div class="doc-info-card">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="var(--text-secondary)"><path d="M13.41,11.41Q14,10.83 14,10q0-0.83-0.59-1.41T12,8T10.59,8.59T10,10t0.59,1.41T12,12t1.41-0.59ZM12,19.35q3.05-2.8 4.53-5.09Q18,11.98 18,10.2q0-2.73-1.74-4.46Q14.53,4 12,4T7.74,5.74Q6,7.47 6,10.2q0,1.78 1.48,4.06T12,19.35ZM12,22q-4.02-3.43-6.01-6.36T4,10.2Q4,6.45 6.41,4.22T12,2t5.59,2.22T20,10.2q0,2.5-1.99,5.44Q16.03,18.58 12,22Zm0-12Z"/></svg>
                    <p>${escapeHTML(doctor.location) || "Not available"}</p>
                </div>

                <div class="doc-info-card">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="var(--text-secondary)"><path d="M4,20q-0.82,0-1.41-0.59T2,18V6Q2,5.18 2.59,4.59T4,4H20q0.83,0 1.41,0.59Q22,5.18 22,6V18q0,0.82-0.59,1.41T20,20H4Zm8-7L4,8V18H20V8l-8,5Zm0-2l8-5H4l8,5ZM4,8V6V8V18V8Z"/></svg>
                    <p>${escapeHTML(doctor.email) || "Email Unavailable"}</p>
                </div>

                <div class="doc-info-card">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="var(--text-secondary)"><path d="M19.95,21q-3.13,0-6.18-1.36T8.23,15.78q-2.5-2.5-3.86-5.55T3,4.05Q3,3.6 3.3,3.3T4.05,3H8.1Q8.45,3 8.73,3.24T9.05,3.8L9.7,7.3Q9.75,7.7 9.68,7.97T9.4,8.45L6.98,10.9q0.5,0.93 1.19,1.79t1.51,1.66q0.78,0.78 1.63,1.44T13.1,17l2.35-2.35q0.22-0.23 0.59-0.34t0.71-0.06l3.45,0.7q0.35,0.1 0.57,0.36T21,15.9v4.05q0,0.45-0.3,0.75T19.95,21ZM6.03,9L7.68,7.35L7.25,5H5.03Q5.15,6.02 5.38,7.02T6.03,9Zm8.95,8.95q0.97,0.43 1.99,0.68T19,18.95v-2.2l-2.35-0.48l-1.68,1.68ZM6.03,9Zm8.95,8.95Z"/></svg>
                    <p>${escapeHTML(doctor.contact) || "Contact Unavailable"}</p>
                </div>
                
                ${doctor.rating?.score != null ? `
                        <p class="doctor-rating">
                            ★ ${Number(doctor.rating.score).toFixed(1)}
                            <span>
                                (${doctor.rating.reviews ?? 0} reviews)
                            </span>
                        </p>
                    ` : ""}
            </div>
        `;

        const copyButton = card.querySelector(".copy-contact");

        if (doctor.contact && copyButton) {

            copyButton.addEventListener("click", async () => {

                try {

                    await navigator.clipboard.writeText(doctor.contact);

                    const originalContent = copyButton.innerHTML;

                    copyButton.textContent = "Copied";
                    copyButton.style.color = "var(--primary)";

                    setTimeout(() => {

                        copyButton.innerHTML = originalContent;
                        copyButton.style.color = "";

                    }, 2000);

                } catch (error) {

                    console.error("Unable to copy contact:", error);

                }

            });

        } else if (copyButton) {

            copyButton.style.display = "none";

        }

        const visitButton = card.querySelector(".visit-site");

        if (visitButton) {

            visitButton.addEventListener("click", () => {

                const url = safeWebsiteURL(doctor.website);

                if (url) {
                    window.open(url, "_blank", "noopener,noreferrer");
                }

            });

        }

        recoContainer.appendChild(card);

    });

}

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);

}

function safeWebsiteURL(value) {

    try {

        const url = new URL(value);

        return ["https:", "http:"].includes(url.protocol)
            ? url.href
            : null;

    } catch {
        return null;
    }

}

// ==========================================
// DYNAMIC RISK COLOR
// ==========================================

function getRiskColor(percentage) {

    if (percentage > 80) {
        return "#EA4335"; // Red
    }

    if (percentage > 50) {
        return "#F2994A"; // Orange
    }

    return "#1A73E8"; // Blue
}

function createPredictionChart(percentage, prediction) {

    const canvas = document.getElementById("prediction-chart");

    const predictionColor = getRiskColor(percentage);

    if (!canvas) return;

    // Prevent duplicate chart instances
    if (predictionChart) {
        predictionChart.destroy();
    }

    predictionChart = new Chart(canvas, {

        type: "doughnut",

        data: {
            labels: [
                "Estimated Readmission Probability",
                "Remaining Probability"
            ],

            datasets: [{
                data: [
                    percentage,
                    100 - percentage
                ],

                backgroundColor: [
                    predictionColor,
                    "#E8EAED"
                ],

                borderWidth: 0,
                borderRadius: [20, 20],
                hoverOffset: 10,

                spacing: 2

            }]
        },

        options: {

            responsive: true,
            maintainAspectRatio: true,
            cutout: "75%",
            clip: false,

            layout: {
                padding: 15
            },

            plugins: {
                legend: {
                    display: false
                },

                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return `${context.label}: ${context.raw.toFixed(2)}%`;
                        }
                    }
                }
            },

            animation: {
                animateRotate: true,
                duration: 2000
            }
        },

        plugins: [centerPercentagePlugin]
    });
}

// ==========================================
// PATIENT-SPECIFIC CONTRIBUTION CHART
// ==========================================

function createContributionChart(contributions, prediction, percentage) {

    const canvas = document.getElementById("contribution-chart");

    if (!canvas || !Array.isArray(contributions)) return;

    if (contributionChart) {
        contributionChart.destroy();
    }

    const predictionColor = getRiskColor(percentage);

    const labels = contributions.map(item => item.feature);

    const values = contributions.map(item => item.contribution);

    contributionChart = new Chart(canvas, {

        type: "bar",

        data: {
            labels: labels,

            datasets: [{
                label: "Model Contribution",
                data: values,
                backgroundColor: predictionColor,
                borderRadius: 6,
                barThickness: 22
            }]
        },

        options: {
            indexAxis: "x",
            responsive: true,
            maintainAspectRatio: false,

            plugins: {
                legend: {
                    display: false
                },

                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const value = context.raw;

                            return value > 0
                                ? `Increases model output: +${value.toFixed(4)}`
                                : `Decreases model output: ${value.toFixed(4)}`;
                        }
                    }
                }
            },

            scales: {
                x: {
                    ticks: {
                        autoSkip: false,
                        maxRotation: 45,
                        minRotation: 0
                    }
                },

                y: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: "Contribution to model log-odds"
                    }
                }
            }
        }
    });

    updateElement(
        "contribution-probability",
        `${Number(percentage).toFixed(2)}%`
    );

   const probabilityElement = document.getElementById("contribution-probability");

    if (probabilityElement) {

        probabilityElement.textContent =
            `${Number(percentage).toFixed(2)}%`;

        probabilityElement.style.color = getRiskColor(percentage);
    }
}

let currentAnalysisName = "Analysis";
let currentAnalysisIsPrivate = 0;

let currentAnalysisEmailData = null;

const params = new URLSearchParams(window.location.search);
const analysisId = params.get("id");

const admissionTypes = {
    1: "Emergency",
    2: "Urgent",
    3: "Elective",
    4: "Newborn",
    5: "Not Available",
    6: "NULL",
    7: "Trauma Center",
    8: "Not Mapped"
};

const dischargeDispositionTypes = {
    1: "Discharged to Home",
    2: "Transferred to Another Hospital",
    3: "Transferred to Skilled Nursing Facility",
    4: "Transferred to Intermediate Care",
    5: "Discharged to Another Facility",
    6: "Home with Home Health Service",
    7: "Left Against Medical Advice",
    8: "Discharged to Home (Other)",
    9: "Admitted as an Inpatient",
    10: "Neonate Discharged",
    11: "Expired",
    12: "Still a Patient",
    13: "Hospice",
    14: "Hospice (Medical Facility)",
    15: "Discharged to Another Facility",
    16: "Unknown",
    17: "Not Mapped",
    18: "Transferred to Another Facility",
    19: "Expired",
    20: "Expired",
    21: "Unknown"
};

const admissionSourceTypes = {
    1: "Physician Referral",
    2: "Clinic Referral",
    3: "HMO Referral",
    4: "Transfer from Hospital",
    5: "Transfer from Skilled Nursing Facility",
    6: "Transfer from Another Healthcare Facility",
    7: "Emergency Room",
    8: "Court / Law Enforcement",
    9: "Not Available",
    10: "Transfer from Hospital",
    11: "Normal Delivery",
    12: "Premature Delivery",
    13: "Sick Baby",
    14: "Extramural Birth",
    15: "Not Available",
    17: "Unknown",
    18: "Transfer from Another Facility",
    19: "Readmission",
    20: "Unknown",
    21: "Unknown",
    22: "Transfer from Another Hospital",
    23: "Born Inside Hospital",
    24: "Born Outside Hospital",
    25: "Transfer from Ambulatory Surgery Center",
    26: "Transfer from Hospice"
};

const adviceElement = document.getElementById("patient-advice");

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

async function loadAnalysis() {

    if (!analysisId) {
        alert("Analysis ID is missing!");
        return;
    }

    try {

        const response = await fetch(
            `/analysis/${encodeURIComponent(analysisId)}`,
            {
                credentials: "same-origin"
            }
        );

        console.log("Analysis API Status:", response.status);

        if (response.status === 401) {
            window.location.replace(
                `/verify?id=${encodeURIComponent(analysisId)}`
            );
            return;
        }

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || "Unable to load analysis");
        }

        currentAnalysisName = result.analysis_name || "Analysis";
        currentAnalysisIsPrivate = Number(result.is_private);

        const analysisNameDisplay =
            document.getElementById("analysis-name-display");

        if (analysisNameDisplay) {
            analysisNameDisplay.textContent = currentAnalysisName ? currentAnalysisName : `Analysis#${analysisId}`;
        }

        const patientData = result.patient_data;

        // Store the analysis information for email generation
        currentAnalysisEmailData = {
            id: result.id,
            analysisName: result.analysis_name || "Analysis",

            patientName: result.patient_name,
            patientAge: result.patient_age,
            patientGender: result.patient_gender,

            analysisDate: formatDate(result.created_at),

            probability: Number(result.readmission_percentage),
            prediction: Number(result.prediction),

            inpatientVisits: patientData.number_inpatient,
            outpatientVisits: patientData.number_outpatient,
            emergencyVisits: patientData.number_emergency,

            admissionType:
                admissionTypes[patientData.admission_type_id] || "Unknown"
        };

        const isReadmissionPredicted =
            Number(result.prediction) === 1;

        const riskLegend = document.querySelector(".risk-color");

        if (riskLegend) {
            riskLegend.style.backgroundColor =
                getRiskColor(Number(result.readmission_percentage));
        }

        console.log("Prediction value:", result.prediction);
        console.log("Is readmission predicted:", isReadmissionPredicted);
        console.log("Analysis result:", result);


        // ==========================================
        // 2. PATIENT DETAILS
        // ==========================================

        updateElement("patient-name", result.patient_name);
        updateElement("patient-age", result.patient_age);
        updateElement("patient-gender", result.patient_gender);
        updateElement("patient-age-group", patientData.age);


        // ==========================================
        // 3. ADMISSION DETAILS
        // ==========================================

        updateElement(
            "admission-type",
            admissionTypes[patientData.admission_type_id] || "Unknown"
        );

        updateElement(
            "discharge-disposition-id",
            dischargeDispositionTypes[patientData.discharge_disposition_id] || "Unknown"
        );

        updateElement(
            "admission-source",
            admissionSourceTypes[patientData.admission_source_id] || "Unknown"
        );


        // ==========================================
        // 4. HOSPITAL VISIT DETAILS
        // ==========================================

        updateElement("inpatient-visits", patientData.number_inpatient);
        updateElement("outpatient-visits", patientData.number_outpatient);
        updateElement("emergency-visits", patientData.number_emergency);


        // ==========================================
        // 5. ANALYSIS INFORMATION
        // ==========================================

        updateElement("analysis-id", result.id);

        updateElement(
            "analysis-date",
            formatDate(result.created_at)
        );

        updateElement(
            "created-display",
            formatDate(result.created_at)
        );

        updateElement(
            "analysis-type",
            result.is_private == 1 ? "Private" : "Public"
        );

        updateElement(
            "private-or-public",
            result.is_private == 1 ? "Private" : "Public"
        )

        // ==========================================
        // CHANGE PASSWORD VISIBILITY
        // ==========================================

        const changePasswordButton =
            document.getElementById("change-password");

        if (changePasswordButton) {
            changePasswordButton.style.display =
                Number(result.is_private) === 1 ? "flex" : "none";
        }

        const icon = document.querySelector("#icon-change");

        if(result.is_private == 1) {
            icon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="currentColor"><path d="M6,22q-0.82,0-1.41-0.59T4,20V10Q4,9.17 4.59,8.59T6,8H7V6Q7,3.92 8.46,2.46T12,1t3.54,1.46T17,6V8h1q0.82,0 1.41,0.59T20,10V20q0,0.82-0.59,1.41T18,22H6Zm0-2H18V10H6V20Zm7.41-3.59Q14,15.83 14,15t-0.59-1.41T12,13t-1.41,0.59Q10,14.18 10,15t0.59,1.41T12,17t1.41-0.59ZM9,8h6V6q0-1.25-0.88-2.13T12,3T9.88,3.88T9,6V8ZM6,20V10V20Z"/></svg>`
        } else {
            icon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="currentColor"><path d="M8.1,21.21q-1.82-0.79-3.17-2.14Q3.58,17.73 2.79,15.9T2,12Q2,9.92 2.79,8.1Q3.58,6.27 4.93,4.93Q6.28,3.57 8.1,2.79Q9.93,2 12,2t3.9,0.79t3.17,2.14q1.35,1.35 2.14,3.17Q22,9.92 22,12t-0.79,3.9t-2.14,3.17q-1.35,1.35-3.17,2.14T12,22q-2.07,0-3.9-0.79ZM11,19.95V18q-0.82,0-1.41-0.59T9,16V15L4.2,10.2q-0.08,0.45-0.14,0.9T4,12q0,3.03 1.99,5.3T11,19.95Zm6.9-2.55q1.02-1.13 1.56-2.51T20,12q0-2.45-1.36-4.48Q17.28,5.5 15,4.6V5q0,0.82-0.59,1.41T13,7H11V9q0,0.42-0.29,0.71T10,10H8v2h6q0.43,0 0.71,0.29T15,13v3h1q0.65,0 1.18,0.39T17.9,17.4Z"/></svg>`
        }


        // ==========================================
        // 6. PREDICTION RESULTS
        // ==========================================

        const predictionHeading =
            document.getElementById("prediction-heading");

        updateElement(
            "prediction-heading",
            isReadmissionPredicted
                ? "Readmission Predicted!"
                : "No Readmission Predicted!"
        );

        if (predictionHeading) {
            predictionHeading.classList.toggle(
                "high-risk",
                isReadmissionPredicted
            );

            predictionHeading.classList.toggle(
                "low-risk",
                !isReadmissionPredicted
            );
        }


        // ==========================================
        // 7. PREDICTION SUBTITLE
        // ==========================================

        const predictionSubTitle =
            document.getElementById("prediction-subtitle");

        updateElement(
            "prediction-subtitle",
            isReadmissionPredicted
                ? "The model estimates an elevated readmission risk. Please discuss this result with your healthcare provider."
                : "The model estimates a lower readmission risk. Continue following your healthcare provider's guidance."
        );

        if (predictionSubTitle) {
            predictionSubTitle.classList.toggle(
                "high-risk",
                isReadmissionPredicted
            );

            predictionSubTitle.classList.toggle(
                "low-risk",
                !isReadmissionPredicted
            );
        }


        // ==========================================
        // 8. PROBABILITY AND THRESHOLD
        // ==========================================

        updateElement(
            "readmission-probability",
            `${Number(result.readmission_percentage).toFixed(2)}%`
        );

        updateElement(
            "probability-display",
            `${Number(result.readmission_percentage).toFixed(2)}%`
        );

        // Generate dynamic prediction chart
        const readmissionPercentage =
            Number(result.readmission_percentage);

        // ==========================================
        // RISK-BASED DOCTOR RECOMMENDATIONS
        // ==========================================

        if (
            Number.isFinite(readmissionPercentage) &&
            readmissionPercentage >= 0 &&
            readmissionPercentage <= 100
        ) {
            await loadDoctorRecommendations(readmissionPercentage);
        }

        // Generate patient-specific contribution chart
        createContributionChart(
            result.contributions,
            Number(result.prediction),
            readmissionPercentage
        );

        if (
            Number.isFinite(readmissionPercentage) &&
            readmissionPercentage >= 0 &&
            readmissionPercentage <= 100
        ) {
            createPredictionChart(readmissionPercentage, Number(result.prediction));
        }

        updateElement(
            "classification-threshold",
            Number(result.classification_threshold).toFixed(4)
        );


        // ==========================================
        // 9. HOSPITALIZATION DETAILS
        // ==========================================

        updateElement("medical-speciality", patientData.medical_specialty);
        updateElement("days-in-hospital", patientData.time_in_hospital);
        updateElement("lab-procedures", patientData.num_lab_procedures);
        updateElement("num-procedures", patientData.num_procedures);
        updateElement("number-medications", patientData.num_medications);
        updateElement("number-diagnoses", patientData.number_diagnoses);


        // ==========================================
        // 10. LABORATORY AND DIABETES DETAILS
        // ==========================================

        updateElement("max_glu_serum", patientData.max_glu_serum);
        updateElement("a1c", patientData.A1Cresult);
        updateElement("change", patientData.change);
        updateElement("diabetes", patientData.diabetesMed);


        // ==========================================
        // 11. MODEL VERSION
        // ==========================================

        updateElement("model-version", "v1.0");


        // ==========================================
        // 12. AI-GENERATED PATIENT GUIDANCE
        // ==========================================

        await loadPatientAdvice(analysisId);

    } catch (error) {

        console.error("Unable to load analysis:", error);

        alert(error.message);
    }
}


async function loadPatientAdvice(analysisId) {

    if (!adviceElement) return;

    Loader.showSection(adviceElement, "Generating AI guidance...");

    try {

        const response = await fetch(
            `${API_URL}/generate-advice`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    analysis_id: Number(analysisId)
                })
            }
        );

        const result = await response.json();

        console.log("Advice API Status:", response.status);
        console.log("Advice API Response:", result);

        if (!response.ok) {
            throw new Error(
                result.detail || "Unable to generate patient guidance."
            );
        }

        if (typeof marked === "undefined") {
            throw new Error("Marked.js is not loaded.");
        }

        if (typeof DOMPurify === "undefined") {
            throw new Error("DOMPurify is not loaded.");
        }

        adviceElement.innerHTML = DOMPurify.sanitize(
            marked.parse(result.advice)
        );

    } catch (error) {

        console.error("AI GUIDANCE ERROR:", error);

        adviceElement.textContent =
            "AI-generated guidance is currently unavailable. Please discuss your analysis with your healthcare provider.";
    }
}


loadAnalysis();

// ==========================================
// DEEP UNDERSTANDING NAVIGATION
// ==========================================

const deepUnderstandButton =
    document.getElementById("deep-understand-button");

if (deepUnderstandButton) {

    deepUnderstandButton.addEventListener("click", () => {

        if (!analysisId) {
            alert("Analysis ID not found.");
            return;
        }

        window.location.href =
            `/understand?id=${encodeURIComponent(analysisId)}`;

    });

}

// ==========================================
// RISK-BASED RECOMMENDATION CLASSIFICATION
// ==========================================

function getRecommendationRisk(percentage) {

    if (percentage > 80) {
        return "high";
    }

    if (percentage > 50) {
        return "moderate";
    }

    return "low";

}

// async function loadPatientAdvice(analysisId) {
    
//     function displayAIAdvice(advice) {
//         const adviceContainer = document.getElementById("ai-advice");

//         if (!adviceContainer) return;

//         // Convert Markdown into formatted HTML
//         adviceContainer.innerHTML = marked.parse(advice);
//     }

//     adviceElement.textContent = "Generating patient guidance...";

//     try {
//         const response = await fetch(
//             "http://127.0.0.1:8000/generate-advice",
//             {
//                 method: "POST",
//                 headers: {
//                     "Content-Type": "application/json"
//                 },

//                 body: JSON.stringify({
//                     analysis_id: Number(analysisId)
//                 })
//             }
//         )

//         const result = await response.json();
        
//         displayAIAdvice(result.advice);

//         if(!response.ok) {
//             throw new Error(result.detail || "Unable to generate guidance")
//         };

//         adviceElement.innerHTML = DOMPurify.sanitize(
//             marked.parse(result.advice)
//         );
        
//     } catch (error) {
//         console.error("Advice error:", error);

//         adviceElement.textContent = "AI generated guidance is currently unavailable. " + "Please discuss your analysis with your healthcare provider."
//     }
// }


const infoIcons = document.querySelectorAll(".info-icon");

infoIcons.forEach(icon => {

    icon.addEventListener("click", (event) => {

        event.stopPropagation();

        // Close other tooltips
        infoIcons.forEach(otherIcon => {
            if (otherIcon !== icon) {
                otherIcon.classList.remove("active");
            }
        });

        // Toggle current tooltip
        icon.classList.toggle("active");

    });

});

// Close tooltip when clicking outside
document.addEventListener("click", () => {

    infoIcons.forEach(icon => {
        icon.classList.remove("active");
    });

});


async function downloadResult(analysisId) {

    try {

        const response = await fetch(
            `${API_URL}/analysis/${analysisId}/download`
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
// DELETE CURRENT ANALYSIS
// ==========================================

async function deleteAnalysis(analysisId) {

    if (!analysisId) {
        alert("Analysis ID not found.");
        return;
    }

    const confirmed = confirm(
        "Are you sure you want to delete this analysis? This action cannot be undone."
    );

    if (!confirmed) return;

    const deleteButton = document.getElementById("delete-analysis");

    try {

        deleteButton.disabled = true;
        deleteButton.textContent = "Deleting...";

        const response = await fetch(
            `${API_URL}/history/${encodeURIComponent(analysisId)}`,
            {
                method: "DELETE",
                credentials: "same-origin"
            }
        );

        // Handle both JSON responses and empty responses
        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(
                result.detail || "Unable to delete this analysis."
            );
        }

        alert("Analysis deleted successfully.");

        window.location.href = "/dashboard";

    } catch (error) {

        console.error("Delete analysis error:", error);

        alert(error.message);

    } finally {

        deleteButton.disabled = false;
        deleteButton.textContent = "Delete Analysis";

    }

}

// ==========================================
// COPY ANALYSIS PAGE LINK
// ==========================================

document.getElementById("copy-analysis-link").addEventListener("click", async () => {

    // Get the current analysis ID from the URL
    const params = new URLSearchParams(window.location.search);
    const analysisId = params.get("id");

    if (!analysisId) {
        alert("Analysis ID not found!");
        return;
    }

    // Generate the current analysis page URL
    // Generate URL based on analysis privacy
    const isPrivate = Number(currentAnalysisIsPrivate) === 1;

    const analysisURL = isPrivate
        ? `${window.location.origin}/verify?id=${encodeURIComponent(analysisId)}`
        : `${window.location.origin}/analysis-result?id=${encodeURIComponent(analysisId)}`;

    const button = document.getElementById("copy-analysis-link");
    const originalContent = button.innerHTML;

    try {

        await navigator.clipboard.writeText(analysisURL);

        button.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="18px" width="18px" fill="var(--google-blue-2)"><path d="M9.55,18l-5.7-5.7l1.43-1.42l4.28,4.28l9.18-9.18L20.15,7.4L9.55,18Z"/></svg>`

    } catch (error) {

        console.error("Copy link error:", error);

        alert("Unable to copy the analysis link.");

    }

    setTimeout(() => {
        button.innerHTML = originalContent;
    }, 3000);

});

// ==========================================
// TASK 1: GENERATE EMAIL CONTENT
// ==========================================

const generateEmailButton =
    document.getElementById("generate-email");

const generateEmailButton2 =
    document.getElementById("generate-email-2");

const emailSubjectInput =
    document.getElementById("email-subject");

const emailMessageInput =
    document.getElementById("email-message");


function generateAnalysisEmail() {

    if (!currentAnalysisEmailData) {
        alert("Analysis information is not available yet. Please wait.");
        return;
    }

    const data = currentAnalysisEmailData;

    const predictionLabel = data.prediction === 1
        ? "Readmission Predicted"
        : "No Readmission Predicted";

    const subject =
        `HosPred Analysis Report - ${data.patientName} (ID: ${data.id})`;

    const body = `
Dear Healthcare Provider,

I hope you are doing well.

I am sharing a patient analysis generated through HosPred for your review and professional assessment.

Patient Information:
- Patient Name: ${data.patientName || "Not available"}
- Age: ${data.patientAge ?? "Not available"}
- Gender: ${data.patientGender || "Not available"}

Analysis Information:
- Analysis ID: ${data.id}
- Analysis Name: ${data.analysisName}
- Analysis Date: ${data.analysisDate}
- Admission Type: ${data.admissionType}

Prediction Results:
- Estimated 30-Day Readmission Probability: ${data.probability.toFixed(2)}%
- Model Prediction: ${predictionLabel}

Previous Hospital Visits:
- Inpatient Visits: ${data.inpatientVisits ?? "Not available"}
- Outpatient Visits: ${data.outpatientVisits ?? "Not available"}
- Emergency Visits: ${data.emergencyVisits ?? "Not available"}

Please review these findings alongside the patient's medical history and current clinical condition.

Kindly note that HosPred provides experimental AI-generated predictions for informational purposes only. These results do not constitute a medical diagnosis and should not replace professional medical evaluation or clinical judgment.

Thank you for your time and consideration.

Best regards,
Shared through HosPred
`.trim();

    emailSubjectInput.value = subject;
    emailMessageInput.value = body;

    generateEmailButton.textContent = "Regenerate Email";
    generateEmailButton2.textContent = "Regenerate Email";
}


// Generate email when the button is clicked
if (generateEmailButton) {

    generateEmailButton.addEventListener(
        "click",
        generateAnalysisEmail
    );

}

if (generateEmailButton2) {

    generateEmailButton2.addEventListener(
        "click",
        generateAnalysisEmail
    );

}

// ==========================================
// TASK 2: VALIDATE EMAIL SHARING DETAILS
// ==========================================

const doctorEmailInput =
    document.getElementById("doctor-email");

const shareAcknowledgement =
    document.getElementById("share-acknowledgement");

const medicalAcknowledgement =
    document.getElementById("medical-acknowledgement");

const openEmailButton =
    document.getElementById("open-email-draft");


function validateEmailSharing() {

    const doctorEmail = doctorEmailInput.value.trim();

    // Validate email address
    if (!doctorEmailInput.checkValidity() || !doctorEmail) {
        alert("Please enter a valid healthcare provider email address.");
        return false;
    }

    // Validate authorization
    if (!shareAcknowledgement.checked) {
        alert("Please confirm that you are authorized to share this analysis.");
        return false;
    }

    // Validate medical disclaimer
    if (!medicalAcknowledgement.checked) {
        alert("Please acknowledge the medical disclaimer before proceeding.");
        return false;
    }

    // Validate generated email
    if (!emailSubjectInput.value || !emailMessageInput.value) {
        alert("Please generate the email before proceeding.");
        return false;
    }

    return true;
}

// ==========================================
// TASK 3: OPEN EMAIL DRAFT
// ==========================================

function openEmailDraft(event) {

    event.preventDefault();

    if (!validateEmailSharing()) {
        return;
    }

    const doctorEmail = doctorEmailInput.value.trim();

    const subject = emailSubjectInput.value;
    const body = emailMessageInput.value;

    const mailtoLink =
        `mailto:${doctorEmail}` +
        `?subject=${encodeURIComponent(subject)}` +
        `&body=${encodeURIComponent(body)}`;

    console.log("Opening email draft...");
    console.log("Recipient:", doctorEmail);
    console.log("Mailto URL length:", mailtoLink.length);

    window.location.href = mailtoLink;

}

if (openEmailButton) {

    openEmailButton.addEventListener(
        "click",
        openEmailDraft
    );

}

// if (openEmailButton) {

//     console.log("Email button found. Registering event...");

//     openEmailButton.addEventListener("click", () => {

//         console.log("OPEN EMAIL BUTTON CLICKED!");

//         openEmailDraft();

//     });

// } else {

//     console.error("Email button not found!");

// }


// const settingsButton = document.getElementById("analysis-settings");
// const settingsDropdown = document.getElementById("settings-dropdown");

// settingsButton.addEventListener("click", () => {

//     settingsDropdown.classList.toggle("show");

// });


// ==========================================
// SETTINGS DROPDOWN
// ==========================================

const settingsButton = document.getElementById("analysis-settings");
const settingsDropdown = document.getElementById("settings-dropdown");

if (settingsButton && settingsDropdown) {

    settingsButton.addEventListener("click", event => {
        event.stopPropagation();
        settingsDropdown.classList.toggle("show");
    });

    document.addEventListener("click", event => {

        if (!event.target.closest(".settings-container")) {
            settingsDropdown.classList.remove("show");
        }

    });

}


// ==========================================
// RE-ANALYSE EXISTING PATIENT
// ==========================================

const reanalyzeButton = document.getElementById("reanalyze");

if (reanalyzeButton) {

    reanalyzeButton.addEventListener("click", async () => {

        if (!analysisId) {
            alert("Analysis ID not found.");
            return;
        }

        try {

            reanalyzeButton.disabled = true;

            const response = await fetch(
                `${API_URL}/analysis/${analysisId}/reanalyze`,
                {
                    method: "POST",
                    credentials: "same-origin"
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.detail || "Unable to re-analyse."
                );
            }

            window.location.href =
                `/analysis-result?id=${encodeURIComponent(result.analysis_id)}`;

        } catch (error) {

            console.error("Re-analysis error:", error);
            alert(error.message);

        } finally {

            reanalyzeButton.disabled = false;

        }

    });

}


// ==========================================
// RENAME EXISTING ANALYSIS
// ==========================================

const renameButton = document.getElementById("rename-analysis");

const renameOverlay = document.getElementById("rename-overlay");
const renameInput = document.getElementById("analysis-name-input");
const renameForm = document.getElementById("rename-form");

const closeRenameButton = document.getElementById("close-rename");
const cancelRenameButton = document.getElementById("cancel-rename");

const saveRenameButton = document.getElementById("save-rename");


// Open rename dialog
if (
    renameButton &&
    renameOverlay &&
    renameInput
) {

    renameButton.addEventListener("click", () => {

        if (!analysisId) {
            alert("Analysis ID not found.");
            return;
        }

        renameInput.value = currentAnalysisName || "";

        renameOverlay.classList.add("active");

        renameInput.focus();

        // Close settings dropdown
        if (settingsDropdown) {
            settingsDropdown.classList.remove("show");
        }

    });

}


// Close rename dialog
function closeRenameDialog() {

    if (renameOverlay) {
        renameOverlay.classList.remove("active");
    }

}


// Close button
if (closeRenameButton) {
    closeRenameButton.addEventListener(
        "click",
        closeRenameDialog
    );
}


// Cancel button
if (cancelRenameButton) {
    cancelRenameButton.addEventListener(
        "click",
        closeRenameDialog
    );
}


// Close when clicking outside the dialog
if (renameOverlay) {

    renameOverlay.addEventListener("click", event => {

        if (event.target === renameOverlay) {
            closeRenameDialog();
        }

    });

}


// Close with Escape key
document.addEventListener("keydown", event => {

    if (event.key === "Escape") {
        closeRenameDialog();
    }

});


// ==========================================
// SAVE NEW ANALYSIS NAME
// ==========================================

if (renameForm) {

    renameForm.addEventListener("submit", async event => {

        event.preventDefault();

        const newName = renameInput.value.trim();

        // Validate name
        if (!newName) {
            alert("Please enter an analysis name.");
            renameInput.focus();
            return;
        }

        if (newName.length > 150) {
            alert("Analysis name cannot exceed 150 characters.");
            return;
        }

        try {

            saveRenameButton.disabled = true;
            saveRenameButton.textContent = "Saving...";

            const response = await fetch(
                `${API_URL}/analysis/${analysisId}/name`,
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

            if (!response.ok) {

                if (response.status === 401) {

                    window.location.href =
                        `/verify?id=${encodeURIComponent(analysisId)}`;

                    return;
                }

                throw new Error(
                    result.detail || "Unable to rename analysis."
                );

            }

            // Update current analysis name
            currentAnalysisName = result.analysis_name;

            // Update displayed title
            const analysisNameDisplay =
                document.getElementById("analysis-name-display");

            if (analysisNameDisplay) {
                analysisNameDisplay.textContent = currentAnalysisName;
            }

            // Close dialog
            closeRenameDialog();

            alert("Analysis renamed successfully.");

        } catch (error) {

            console.error("Rename error:", error);
            alert(error.message);

        } finally {

            saveRenameButton.disabled = false;
            saveRenameButton.textContent = "Save Changes";

        }

    });

}

// ======================================================
// TASK 1: GET ELEMENTS AND CONTROL THE PRIVACY DIALOGS
// ======================================================

const privacyOverlay = document.getElementById("privacy-overlay");
const privacyOwnerOverlay = document.getElementById("privacy-owner-overlay");
const privacyPasswordOverlay = document.getElementById("privacy-password-overlay");

const privacyTitle = document.getElementById("privacy-dialogue-title");
const privacyMessage = document.getElementById("privacy-dialogue-message");

const confirmPrivacyButton = document.getElementById("confirm-privacy");

const closePrivacyButton = document.getElementById("close-privacy");
const cancelPrivacyButton = document.getElementById("cancel-privacy");

const ownerPasswordForm = document.getElementById("privacy-owner-form");
const ownerPasswordInput = document.getElementById("device-owner-password");

const closeOwnerButton = document.getElementById("close-privacy-owner");
const cancelOwnerButton = document.getElementById("cancel-privacy-owner");
const verifyOwnerButton = document.getElementById("verify-privacy-owner");

const closePasswordButton = document.getElementById("close-privacy-password");
const cancelPasswordButton = document.getElementById("cancel-privacy-password");

const privacyPasswordForm = document.getElementById("privacy-password-form");

const newPasswordInput = document.getElementById("new-analysis-password");
const confirmPasswordInput = document.getElementById("confirm-analysis-password");

const savePrivacyPasswordButton =
    document.getElementById("save-privacy-password");

const changePrivacyButton = document.getElementById("change-privacy-button");

const privacyParams = new URLSearchParams(window.location.search);
const privacyAnalysisId = privacyParams.get("id");

const deviceMessage = document.getElementById("device-message");


// Temporarily holds the ownership password during this flow.
let deviceOwnerPassword = "";


// ======================================================
// OPEN PRIVACY CONFIRMATION
// ======================================================

function openPrivacyDialog() {

    const isPrivate = Number(currentAnalysisIsPrivate) === 1;

    if (isPrivate) {

        privacyTitle.textContent = "Make Analysis Public?";

        privacyMessage.textContent =
            "Are you sure you want to make this analysis public? Anyone with the analysis link will be able to access its results without password verification.";

        confirmPrivacyButton.textContent = "Make Public";

    } else {

        privacyTitle.textContent = "Make Analysis Private?";

        privacyMessage.textContent =
            "Are you sure you want to make this analysis private? You will need to verify device ownership and set an analysis password.";

        confirmPrivacyButton.textContent = "Continue";
    }

    privacyOverlay.style.display = "flex";
}


// ======================================================
// CLOSE PRIVACY DIALOGS
// ======================================================

function closePrivacyDialog() {
    privacyOverlay.style.display = "none";
}

function closeOwnerPasswordDialog() {

    privacyOwnerOverlay.style.display = "none";

    ownerPasswordForm.reset();

    deviceOwnerPassword = "";
}

function closePrivacyPasswordDialog() {

    privacyPasswordOverlay.style.display = "none";

    privacyPasswordForm.reset();

    deviceOwnerPassword = "";

    ownerPasswordForm.reset();
}


// Open confirmation dialog
changePrivacyButton.addEventListener("click", openPrivacyDialog);


// Close confirmation dialog
closePrivacyButton.addEventListener("click", closePrivacyDialog);
cancelPrivacyButton.addEventListener("click", closePrivacyDialog);


// Close ownership dialog
closeOwnerButton.addEventListener("click", closeOwnerPasswordDialog);
cancelOwnerButton.addEventListener("click", closeOwnerPasswordDialog);


// Close analysis password dialog
closePasswordButton.addEventListener("click", closePrivacyPasswordDialog);
cancelPasswordButton.addEventListener("click", closePrivacyPasswordDialog);




// ======================================================
// TASK 2: HANDLE THE PRIVACY DECISION
// ======================================================

confirmPrivacyButton.addEventListener("click", async () => {

    const isPrivate = Number(currentAnalysisIsPrivate) === 1;

    // ==========================================
    // PRIVATE → PUBLIC
    // ==========================================

    if (isPrivate) {

        try {

            confirmPrivacyButton.disabled = true;
            confirmPrivacyButton.textContent = "Updating...";

            const response = await fetch(
                `${API_URL}/analysis/${privacyAnalysisId}/privacy`,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        is_private: false
                    })
                }
            );

            const result = await response.json();

            if (!response.ok) {

                if (response.status === 401) {
                    window.location.href =
                        `/verify?id=${encodeURIComponent(privacyAnalysisId)}`;
                    return;
                }

                throw new Error(
                    result.detail || "Unable to change privacy."
                );
            }

            currentAnalysisIsPrivate = 0;

            closePrivacyDialog();

            alert("Analysis is now public.");

            window.location.reload();

        } catch (error) {

            alert(error.message);

        } finally {

            confirmPrivacyButton.disabled = false;
            confirmPrivacyButton.textContent = "Make Public";
        }

    }

    // ==========================================
    // PUBLIC → PRIVATE
    // ==========================================

    else {

        closePrivacyDialog();

        ownerPasswordForm.reset();

        privacyOwnerOverlay.style.display = "flex";

        ownerPasswordInput.focus();
    }

});


// ======================================================
// TASK 3: COLLECT DEVICE OWNERSHIP PASSWORD
// ======================================================


ownerPasswordForm.addEventListener("submit", async (event) => {

    deviceMessage.style.color = "gray";
    deviceMessage.textContent = "Verifying...";

    event.preventDefault();

    const enteredPassword = ownerPasswordInput.value;

    if (!enteredPassword.trim()) {
        alert("Please enter your device ownership password.");
        ownerPasswordInput.focus();
        return;
    }

    try {

        verifyOwnerButton.disabled = true;
        verifyOwnerButton.textContent = "Verifying...";

        const response = await fetch(
            `${API_URL}/verify-device-ownership`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    owner_password: enteredPassword
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.detail || "Unable to verify device ownership."
            );
        }

        // Store the password only after successful verification.
        deviceOwnerPassword = enteredPassword;

        // Clear the visible ownership password field.
        ownerPasswordInput.value = "";

        // Open the analysis password dialog.
        privacyOwnerOverlay.style.display = "none";
        privacyPasswordOverlay.style.display = "flex";

        newPasswordInput.focus();

        deviceMessage.textContent = "";

    } catch (error) {

        deviceMessage.textContent = error.message;

        deviceMessage.style.color = "Red";

        // Keep the ownership dialog open for another attempt.
        ownerPasswordInput.focus();
        ownerPasswordInput.select();

    } finally {

        verifyOwnerButton.disabled = false;
        verifyOwnerButton.textContent = "Continue";

    }

});



// ======================================================
// TASK 4: SET ANALYSIS PASSWORD AND MAKE IT PRIVATE
// ======================================================

privacyPasswordForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const newPassword = newPasswordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    if (!deviceOwnerPassword) {
        alert("Device ownership verification is required.");

        closePrivacyPasswordDialog();

        privacyOwnerOverlay.style.display = "flex";

        ownerPasswordInput.focus();

        return;
    }

    if (newPassword.length < 8) {
        alert("Password must contain at least 8 characters.");
        newPasswordInput.focus();
        return;
    }

    if (newPassword !== confirmPassword) {
        alert("Passwords do not match.");
        confirmPasswordInput.focus();
        return;
    }

    try {

        savePrivacyPasswordButton.disabled = true;
        savePrivacyPasswordButton.textContent = "Updating...";

        const response = await fetch(
            `${API_URL}/analysis/${privacyAnalysisId}/privacy`,
            {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    is_private: true,
                    owner_password: deviceOwnerPassword,
                    new_password: newPassword
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {

            if (response.status === 401) {
                window.location.href =
                    `/verify?id=${encodeURIComponent(privacyAnalysisId)}`;
                return;
            }

            throw new Error(
                result.detail || "Unable to make analysis private."
            );
        }

        currentAnalysisIsPrivate = 1;

        closePrivacyPasswordDialog();

        alert("Analysis is now private. Your password has been set.");

        window.location.reload();

    } catch (error) {

        alert(error.message);

    } finally {

        savePrivacyPasswordButton.disabled = false;
        savePrivacyPasswordButton.textContent = "Make Private";
    }

});

// ==========================================
// DELETE BUTTON EVENT
// ==========================================

const deleteAnalysisButton = document.getElementById("delete-analysis");

if (deleteAnalysisButton) {

    deleteAnalysisButton.addEventListener("click", () => {
        deleteAnalysis(analysisId);
    });

}