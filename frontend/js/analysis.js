const API_URL = window.location.origin;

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


// alert("API URL: " + API_URL);

// const newAnalysis = document.getElementById("new-analysis");

// newAnalysis.addEventListener("click", () => {
//     window.location.href = "new-analysis.html";
// });


// TASK 1: Store the explanations for each field

const fieldInformation = {

    "patient-name":
        "Enter the patient's name. This is used only to identify the prediction record and is not sent to the ML model.",

    "age":
        "Select the patient's age range. The model uses categorical age groups rather than an exact age.",

    "gender":
        "Select the patient's recorded gender. Use the same category format as the model's training data.",

    "medical_specialty":
        "The medical specialty of the physician responsible for the patient's care. Use a category supported by your training dataset.",

    "days-in-hospital":
        "Total number of days the patient stayed in the hospital during this encounter.",

    "lab-procedures":
        "Total number of laboratory tests performed during the hospital encounter.",

    "number-procedures":
        "Total number of non-laboratory procedures performed during the encounter.",

    "number-medications":
        "Total number of distinct medications administered or prescribed during the encounter.",

    "number-diagnoses":
        "Total number of diagnoses recorded for the patient during the encounter.",

    "admission-id":
        "Numeric code representing the type of hospital admission. Enter the ID according to your dataset's mapping.",

    "discharge-id":
        "Numeric code representing the patient's discharge destination or disposition. Refer to your dataset's mapping.",

    "admission-source":
        "Numeric code identifying where the patient was referred or admitted from. Use the original dataset's mapping.",

    "outpatient":
        "Number of outpatient visits made by the patient in the period represented by your dataset.",

    "emergency":
        "Number of emergency visits made by the patient in the period represented by your dataset.",

    "inpatient":
        "Number of previous inpatient visits made by the patient in the period represented by your dataset.",

    "glucose":
        "The maximum glucose serum test result category recorded for the patient.",

    "a1c":
        "The HbA1c test result category, which represents the patient's average blood glucose level over approximately the previous 2–3 months.",

    "med-change":
        "Indicates whether the patient's diabetes medication dosage or type was changed during the encounter.",

    "diabetes":
        "Indicates whether the patient was prescribed diabetes medication."
};


// TASK 2: Select all information icons

const infoIcons = document.querySelectorAll("[data-info]");


// TASK 3: Display the correct tooltip on hover or keyboard focus

infoIcons.forEach((icon) => {

    const infoId = icon.dataset.info;

    const message = fieldInformation[infoId];

    // Skip if no explanation exists
    if (!message) return;

    // Create tooltip element
    const tooltip = document.createElement("div");

    tooltip.classList.add("info-tooltip");

    tooltip.textContent = message;

    // Add tooltip inside its respective icon
    icon.appendChild(tooltip);

    // Mouse hover
    icon.addEventListener("mouseenter", () => {
        icon.classList.add("show-tooltip");
    });

    icon.addEventListener("mouseleave", () => {
        icon.classList.remove("show-tooltip");
    });

    // Keyboard accessibility
    icon.setAttribute("tabindex", "0");
    icon.setAttribute("aria-label", message);

    icon.addEventListener("focus", () => {
        icon.classList.add("show-tooltip");
    });

    icon.addEventListener("blur", () => {
        icon.classList.remove("show-tooltip");
    });

});


const advancedToggle = document.getElementById("advanced-toggle");
const advancedFields = document.getElementById("advanced-fields");

advancedToggle.addEventListener("click", () => {

    const isExpanded = advancedToggle.getAttribute("aria-expanded") === "true";

    // TASK 1: Toggle the visibility of advanced fields
    advancedFields.hidden = isExpanded;

    // TASK 2: Update the button text
    advancedToggle.textContent = isExpanded
        ? `Advanced Analysis`
        : `Hide Advanced Analysis`;

    // TASK 3: Update accessibility state
    advancedToggle.setAttribute("aria-expanded", String(!isExpanded));

});

// Prediction Info Gathering from Analysis Form

const form = document.getElementById("analysis-form-submit");
const submitButton = form.querySelector('button[type="submit"]');


// ==========================================
// FORM VALIDATION
// ==========================================

const formStatus = document.getElementById("form-status");

function validateAnalysisForm() {

    const patientAge = Number(
        document.getElementById("patient-age").value
    );

    const ageGroup = document.getElementById("age").value;

    console.log("Patient age:", patientAge);
    console.log("Selected age group:", JSON.stringify(ageGroup));
    
    const admissionType = document.getElementById(
        "admission_type_id"
    ).value;

    const admissionSource = document.getElementById(
        "admission_source_id"
    ).value;

    // Clear previous errors
    formStatus.textContent = "";
    formStatus.hidden = true;

    // 1. Validate age group consistency

    const expectedAgeGroup = `[${Math.floor(patientAge / 10) * 10}-${Math.floor(patientAge / 10) * 10 + 10})`;
    
    // Special handling for age 100-120
    if (patientAge >= 100) {
        if (ageGroup !== "[90-100)") {
            return showFormError(
                "Please select the correct age group for the patient's age."
            );
        }
    } else if (ageGroup !== expectedAgeGroup) {
        
        return showFormError(
            "Patient age and selected age group do not match."
        );
    }
    
    console.log("Expected age group:", expectedAgeGroup);
    // 2. Validate newborn admission
    
    if (admissionType === "4" && patientAge !== 0) {
        
        return showFormError(
            "Newborn admission requires the patient's age to be recorded as 0 years in this form."
        );
    }
    
    // 3. Validate Sick Baby admission source
    
    if (admissionSource === "13" && patientAge !== 0) {

        return showFormError(
            "Sick Baby admission source is intended for newborn patients. Please verify the patient's age and admission source."
        );
    }

    return true;
}


// Reusable error display

function showFormError(message) {

    formStatus.textContent = message;
    formStatus.hidden = false;

    formStatus.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });

    return false;
}

function clearFormStatus() {

    formStatus.textContent = "";
    formStatus.hidden = true;
}

// Clear previous validation errors when relevant fields change

[
    "patient-age",
    "age",
    "admission_type_id",
    "admission_source_id"
].forEach((id) => {

    const field = document.getElementById(id);

    field.addEventListener("change", clearFormStatus);

});


form.addEventListener("submit", async (event) => {

    event.preventDefault();

    // 1. Validate private analysis password
    if (!validatePassword()) {

        privateDisplay.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });

        return;
    }

    // 2. Validate patient and admission details
    if (!validateAnalysisForm()) {
        return;
    }

    // Prevent multiple submissions
    Loader.showInline(submitButton, "Analyzing...");
    // submitButton.textContent = "Analyzing...";

    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());

    // Convert visibility selection into backend format
    data.is_private = data.visibility === "private";

    // Remove visibility because FastAPI does not expect it
    delete data.visibility;

    // Send password only for private analysis
    data.analysis_password = data.is_private
        ? analysisPassword.value
        : null;

    // Remove confirmation password (backend doesn't need it)
    delete data.confirm_password;

    console.log("Collected form data:", data);

    // Convert numeric fields from strings into numbers
    const numericFields = [
        "time_in_hospital",
        "num_lab_procedures",
        "num_procedures",
        "num_medications",
        "number_outpatient",
        "number_emergency",
        "number_inpatient",
        "number_diagnoses",
        "admission_type_id",
        "discharge_disposition_id",
        "admission_source_id"
    ];

    numericFields.forEach((field) => {
        data[field] = data[field] === ""
            ? null
            : Number(data[field]);
    });

    try {


        console.log("STEP 1: Entered try block");
        console.log("STEP 2: API URL =", API_URL);
        console.log("STEP 3: Sending request to /predict");

        const response = await fetch(
            `${API_URL}/predict`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "include",
                body: JSON.stringify(data)
            }
        );

        console.log("STEP 4: Response received", response.status);

        const result = await response.json();

        if (!response.ok) {

            if (Array.isArray(result.detail)) {

                const errors = result.detail.map((error) => {
                    return `${error.loc.join(" → ")}: ${error.msg}`;
                });

                throw new Error(errors.join("\n"));

            }

            throw new Error(
                result.detail || "Analysis failed!"
            );
        }

        console.log("Prediction:", result);

        // Redirect to the individual analysis result
        window.location.href =
            `/analysis-result?id=${encodeURIComponent(result.analysis_id)}`;

    } catch (error) {

        console.error("Prediction request failed:", error);
        console.error("Error name:", error.name);
        console.error("Error message:", error.message);

        showFormError(error.message);

        Loader.hideInline(submitButton);
    }

});

// ==========================================
// 1. PRIVATE ANALYSIS PASSWORD
// ==========================================

const publicOption = document.getElementById("public");
const privateOption = document.getElementById("private");

const privateDisplay = document.getElementById("private-display");

const analysisPassword = document.getElementById("analysis_password");
const confirmPassword = document.getElementById("confirm_password");

const passwordMessage = document.getElementById("password-message");

const analysisForm = document.getElementById("analysis-form-submit");


// Show / Hide password section

function updateVisibility() {

    const isPrivate = privateOption.checked;

    privateDisplay.hidden = !isPrivate;

    analysisPassword.required = isPrivate;
    confirmPassword.required = isPrivate;

    if (!isPrivate) {

        analysisPassword.value = "";
        confirmPassword.value = "";

        passwordMessage.textContent = "";

    }

}

publicOption.addEventListener("change", updateVisibility);
privateOption.addEventListener("change", updateVisibility);


// Check password matching

function validatePassword() {

    if (!privateOption.checked) {
        return true;
    }

    const password = analysisPassword.value;
    const confirm = confirmPassword.value;

    if (password.length < 8) {

        passwordMessage.textContent =
            "Password must contain at least 8 characters.";

        return false;
    }

    if (password !== confirm) {

        passwordMessage.textContent =
            "Passwords do not match.";

        return false;
    }

    passwordMessage.textContent = "Password confirmed.";

    return true;
}


// Validate when the user submits the form

// analysisForm.addEventListener("submit", event => {

//     if (!validatePassword()) {

//         event.preventDefault();

//         privateDisplay.scrollIntoView({
//             behavior: "smooth",
//             block: "center"
//         });

//     }

// });


// Initial state

updateVisibility();


