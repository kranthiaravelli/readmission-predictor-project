
import os
from pathlib import Path

import json
from backend.database import get_db_connection

import joblib
import pandas as pd

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, model_validator

from fastapi.middleware.cors import CORSMiddleware
from typing import Optional

# This is for Advice Generation!
from groq import Groq

# Reportlab for PDF generation

from io import BytesIO
from html import escape

from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, RedirectResponse

from fastapi.responses import JSONResponse

from fastapi.responses import StreamingResponse

from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle
)

from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak

# For Passwrod Hashing

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, VerificationError

import secrets
import hashlib

from datetime import datetime, timedelta, timezone

from fastapi import Request, Response

from fastapi import Query


password_hasher = PasswordHasher()

# ==========================================
# SESSION CONFIGURATION
# ==========================================

SESSION_DURATION_MINUTES = 15

SESSION_COOKIE_NAME = "hos_pred_session"

SESSION_COOKIE_SECURE = True  # Local development
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "lax"

DEVICE_COOKIE_NAME = "hos_pred_device"
DEVICE_COOKIE_MAX_AGE = 30 * 24 * 60 * 60  # 30 days

# ==========================================
# 1. MODEL CONFIGURATION
# ==========================================

PROJECT_ROOT = Path(__file__).resolve().parent.parent

MODEL_PATH = Path(
    os.getenv(
        "MODEL_PATH",
        str(PROJECT_ROOT / "models" / "readmission.1.0.1.pkl")
    )
)

if not MODEL_PATH.exists():
    raise FileNotFoundError(
        f"Model file not found: {MODEL_PATH}"
    )

artifact = joblib.load(MODEL_PATH)

model = artifact["model"]
threshold = float(artifact["threshold"])

print("Model loaded successfully!")
print("Model path:", MODEL_PATH)
print("Classification threshold:", threshold)


# ==========================================
# 2. FASTAPI APPLICATION
# ==========================================

app = FastAPI(
    title="Hospital Readmission Prediction API",
    description=(
        "API for experimental prediction of "
        "30-day hospital readmission risk."
    ),
    version="1.0.0"
)

# ==========================================
# FRONTEND CONFIGURATION
# ==========================================

FRONTEND_DIR = PROJECT_ROOT / "frontend"

app.mount(
    "/static",
    StaticFiles(directory=FRONTEND_DIR),
    name="static"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "https://gills-establish-anew.ngrok-free.dev"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)



# ==========================================
# 3. PATIENT INPUT SCHEMA
# ==========================================

class PatientInput(BaseModel):

    model_config = ConfigDict(extra="forbid")

    # Patient details (not ML features)
    patient_name: str
    patient_age: str
    patient_gender: str

    # Numerical features
    time_in_hospital: int | None
    num_lab_procedures: int | None
    num_procedures: int | None
    num_medications: int | None
    number_outpatient: int | None
    number_emergency: int | None
    number_inpatient: int | None
    number_diagnoses: int | None

    # Categorical features
    # gender: str | None
    age: str | None
    medical_specialty: str | None

    admission_type_id: int | None
    discharge_disposition_id: int | None
    admission_source_id: int | None

    max_glu_serum: str | None
    A1Cresult: str | None
    change: str | None
    diabetesMed: str | None

    is_private: bool = False
    analysis_password: Optional[str] = None
    
    # ==========================================
    # PATIENT INPUT VALIDATION
    # ==========================================

    @model_validator(mode="after")
    def validate_patient_information(self):

        # Convert patient age into an integer
        try:
            patient_age = int(self.patient_age)
        except (ValueError, TypeError):
            raise ValueError(
                "Patient age must be a valid whole number."
            )

        # Validate age range
        if not 0 <= patient_age <= 120:
            raise ValueError(
                "Patient age must be between 0 and 120 years."
            )

        # Validate age group consistency
        age_group_start = (patient_age // 10) * 10

        expected_age_group = (
            f"[{age_group_start}-{age_group_start + 10})"
        )

        # The dataset's final age category is [90-100)
        if patient_age >= 90:
            expected_age_group = "[90-100)"

        if self.age != expected_age_group:
            raise ValueError(
                f"Age {patient_age} does not match the selected age group. "
                f"Expected: {expected_age_group}."
            )

        if self.age != expected_age_group:
            raise ValueError(
                f"Age {patient_age} does not match the selected age group. "
                f"Expected: {expected_age_group}."
            )
        
        # Newborn admission validation
        if (
            self.admission_type_id == 4
            and patient_age != 0
        ):
            raise ValueError(
                "Newborn admission requires the patient's recorded age to be 0 years."
            )

        # Sick Baby admission source validation
        if (
            self.admission_source_id == 13
            and patient_age != 0
        ):
            raise ValueError(
                "Sick Baby admission source requires the patient's recorded age to be 0 years."
            )

        return self
    

class AdviceRequest(BaseModel):
    analysis_id: int

class ExplanationRequest(BaseModel):
    analysis_id: int

class AnalysisVerification(BaseModel):
    analysis_id: int
    password: str

class AnalysisNameUpdate(BaseModel):

    analysis_name: str

class AnalysisPrivacyUpdate(BaseModel):

    owner_password: Optional[str] = None
    is_private: bool
    new_password: Optional[str] = None

class DeviceRegistration(BaseModel):
    owner_name: str
    owner_password: str    

class DeviceOwnershipVerification(BaseModel):
    owner_password: str

# ==========================================
# 4. HOME ENDPOINT
# ==========================================

@app.get("/")
def serve_home(request: Request):

    try:
        get_current_device(request)

        return FileResponse(FRONTEND_DIR / "index.html")

    except HTTPException:
        return RedirectResponse(
            url="/device-registration",
            status_code=303
        )

@app.get("/about")
def show_about():
    return FileResponse(FRONTEND_DIR / "about.html")


# ==========================================
# 5. HEALTH CHECK ENDPOINT
# ==========================================

@app.get("/health")
def health_check():

    return {
        "status": "healthy",
        "model_loaded": model is not None
    }


# ==========================================
# 6. MODEL INFORMATION ENDPOINT
# ==========================================

@app.get("/model-info")
def model_info():

    return {
        "model_name": "Balanced Logistic Regression",
        "prediction_target": "30-day readmission",
        "input_features": 18,
        "classification_threshold": threshold
    }


# ==========================================
# 7. PREDICTION ENDPOINT
# ==========================================

@app.get("/predict")
def predict_page():
    
    return FileResponse(
        FRONTEND_DIR / "new-analysis.html"
    )

@app.post("/predict")
async def predict_readmission(
    patient: PatientInput, 
    request: Request, 
    response: Response
):

    # Get the registered device making this analysis
    device = get_current_device(request)

    device_id = device["id"]

    connection = None
    cursor = None

    if patient.is_private:

        if not patient.analysis_password:
            raise HTTPException(
                status_code=400,
                detail="A password is required for private analysis."
            )

        if len(patient.analysis_password) < 8:
            raise HTTPException(
                status_code=400,
                detail="Password must contain at least 8 characters."
            )

    else:

        if patient.analysis_password:
            raise HTTPException(
                status_code=400,
                detail="A password should only be provided for private analysis."
            )


    try:

        patient_data = patient.model_dump(
            exclude={
                "patient_name",
                "patient_age",
                "patient_gender",
                "is_private",
                "analysis_password"
            }
        )

        patient_data["gender"] = patient.patient_gender

        # Convert patient input into a DataFrame
        input_data = pd.DataFrame(
            [patient_data]
        )

        # Generate readmission probability
        probability = model.predict_proba(
            input_data
        )[0][1]

        # Apply selected classification threshold
        prediction = int(probability >= threshold)

        contributions = get_prediction_contributions(input_data)

        print("\n========== PATIENT CONTRIBUTIONS ==========")

        for item in contributions:
            print(item)

        print("===========================================\n")

        prediction_label = (
            "Predicted readmission"
            if prediction == 1
            else "No predicted readmission"
        )

        percentage = round(float(probability) * 100, 2)

        connection = get_db_connection()

        password_hash = (
            hash_analysis_password(patient.analysis_password)
            if patient.is_private
            else None
        )
        
        # Generate owner token for analysis management
        owner_token = generate_session_token()

        owner_token_hash = hash_session_token(owner_token)

        cursor = connection.cursor()

        query = """
            INSERT INTO prediction_history (
                patient_name,
                patient_age,
                patient_gender,
                patient_data,
                readmission_probability,
                readmission_percentage,
                prediction,
                prediction_label,
                classification_threshold,
                is_private,
                password_hash,
                owner_token_hash,
                device_id
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """

        values = (
            patient.patient_name,
            patient.patient_age,
            patient.patient_gender,
            json.dumps(patient_data),
            float(probability),
            percentage,
            prediction,
            prediction_label,
            threshold,
            patient.is_private,
            password_hash,
            owner_token_hash,
            device_id
        )

        cursor.execute(query, values)

        analysis_id = cursor.lastrowid

        response.set_cookie(
            key=f"hos_pred_owner_{analysis_id}",
            value=owner_token,
            max_age=365 * 24 * 60 * 60,
            httponly=True,
            secure=SESSION_COOKIE_SECURE,
            samesite=SESSION_COOKIE_SAMESITE,
            path="/"
        )

        # ==========================================
        # CREATE ACCESS SESSION FOR PRIVATE ANALYSIS
        # ==========================================

        if patient.is_private:

            session_token = generate_session_token()

            token_hash = hash_session_token(session_token)

            expires_at = get_session_expiry()

            cursor.execute("""
                INSERT INTO analysis_access_sessions (
                    analysis_id,
                    token_hash,
                    expires_at
                )
                VALUES (%s, %s, %s)
            """, (
                analysis_id,
                token_hash,
                expires_at
            ))

            # Set the session cookie
            response.set_cookie(
                key=f"hos_pred_session_{analysis_id}",
                value=session_token,
                max_age=SESSION_DURATION_MINUTES * 60,
                httponly=SESSION_COOKIE_HTTPONLY,
                secure=SESSION_COOKIE_SECURE,
                samesite=SESSION_COOKIE_SAMESITE,
                path="/"
            )

        connection.commit()

        return {
            "analysis_id": analysis_id,
            "patient_name": patient.patient_name,
            "patient_age": patient.patient_age,
            "patient_gender": patient.patient_gender,
            "readmission_probability": round(
                float(probability), 4
            ),
            "contributions": contributions,
            "readmission_percentage": percentage,
            "prediction": prediction,
            "prediction_label": prediction_label,
            "classification_threshold": round(
                threshold, 4
            )
        }

    except Exception as error:

        if connection:
            connection.rollback()

        print("Prediction error:", error)

        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while generating the prediction."
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()



# ==========================================
# 8. GET INDIVIDUAL ANALYSIS
# ==========================================

@app.get("/dashboard")
def dashboard_page():

    return FileResponse(
        FRONTEND_DIR / "predict.html"
    )

@app.get("/analysis/{analysis_id}")
def get_analysis(analysis_id: int,
                 request: Request
                ):

    connection = None
    cursor = None

    try:

        # Verify analysis access
        verify_analysis_session(
            analysis_id,
            request
        )

        # 1. Connect to MySQL
        connection = get_db_connection()

        # 2. Create dictionary cursor
        cursor = connection.cursor(dictionary=True)

        # 3. Fetch analysis using its ID
        query = """
            SELECT
                id,
                analysis_name,
                patient_name,
                patient_age,
                patient_gender,
                patient_data,
                readmission_probability,
                readmission_percentage,
                prediction,
                prediction_label,
                classification_threshold,
                is_private,
                ai_advice,
                advice_model,
                created_at
            FROM prediction_history
            WHERE id = %s
        """

        cursor.execute(query, (analysis_id,))

        result = cursor.fetchone()

        # 4. Check whether analysis exists
        if result is None:
            raise HTTPException(
                status_code=404,
                detail="Analysis not found"
            )

        
        # 5. Convert JSON data into Python dictionary
        if isinstance(result["patient_data"], str):
            result["patient_data"] = json.loads(
                result["patient_data"]
            )

        # 6. Calculate patient-specific contributions
        input_data = pd.DataFrame(
            [result["patient_data"]]
        )

        result["contributions"] = get_prediction_contributions(
            input_data
        )

        # 7. Return saved analysis
        return result


    except HTTPException:
        raise

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=f"Unable to retrieve analysis: {str(error)}"
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()



@app.post("/generate-advice")
def generate_advice(advice_request: AdviceRequest,
                    http_request: Request
                ):

    connection = None
    cursor = None

    try:

        # Verify analysis access
        verify_analysis_session(
            advice_request.analysis_id,
            http_request
        )
        
        # 1. Connect to database
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        # 2. Retrieve prediction and previously saved advice
        query = """
            SELECT prediction, ai_advice, advice_model
            FROM prediction_history
            WHERE id = %s
        """

        cursor.execute(query, (advice_request.analysis_id,))
        result = cursor.fetchone()

        if result is None:
            raise HTTPException(
                status_code=404,
                detail="Analysis not found"
            )

        # 3. If advice already exists, return it
        if result["ai_advice"] and result["ai_advice"].strip():

            return {
                "analysis_id": advice_request.analysis_id,
                "advice": result["ai_advice"],
                "model": result["advice_model"],
                "cached": True
            }

        # 4. Check API key only when generation is needed
        api_key = os.getenv("GROQ_API_KEY")

        if not api_key:
            raise HTTPException(
                status_code=500,
                detail="Groq API key is not configured"
            )

        prediction = int(result["prediction"])

        model_output = (
            "The experimental model classified this result as "
            "readmission predicted."
            if prediction == 1
            else
            "The experimental model classified this result as "
            "no readmission predicted."
        )

        # 5. Initialize Groq
        client = Groq(api_key=api_key)

        model_name = os.getenv(
            "GROQ_MODEL",
            "openai/gpt-oss-20b"
        )

        # 6. Generate patient-friendly guidance
        completion = client.chat.completions.create(
            model=model_name,
            messages=[
                {
                    "role": "system",
                    "content": """
                        You are a patient-friendly health education assistant.

                        Your task is to explain an experimental hospital readmission
                        prediction in a summarized but meaningful way.

                        STRICT OUTPUT REQUIREMENTS:

                        - Write EXACTLY 2 paragraphs.
                        - Each paragraph must contain 3-4 complete sentences.
                        - Each paragraph must provide useful information.
                        - Separate the paragraphs using a blank line.
                        - Use Markdown **bold** to highlight important phrases.
                        - Never return just a disclaimer or a single sentence.

                        PARAGRAPH 1:
                        Explain what the model's prediction means in simple language.
                        Clarify that the prediction is an experimental estimate and
                        does not confirm whether readmission will happen.

                        PARAGRAPH 2:
                        Provide general, practical guidance such as following discharge
                        instructions, attending scheduled follow-ups, and communicating
                        health concerns to the healthcare provider.

                        SAFETY RULES:
                        - Do not diagnose any medical condition.
                        - Do not prescribe or suggest changing medication.
                        - Do not invent patient symptoms or medical history.
                        - Do not claim that readmission is certain or impossible.
                        - If symptoms become new or worse, advise contacting a
                        healthcare professional promptly.

                        Use simple, professional, reassuring English.
                        Return only the two paragraphs.
                        """
                },
                {
                    "role": "user",
                    "content": f"""
                    Model output:
                    {model_output}

                    Write short, general patient guidance
                    explaining this result.
                    """
                }
            ],
            temperature=0.3,
            max_completion_tokens=700
        )

        # 7. Extract generated guidance
        advice = (
            completion.choices[0].message.content or ""
        ).strip()

        if not advice:
            print("Groq returned an empty response.")
            print("Finish reason:", completion.choices[0].finish_reason)
            print("Full response:", completion)

            raise ValueError("Empty guidance response")

        advice = advice.strip()

        # 8. Save advice in the database
        update_query = """
            UPDATE prediction_history
            SET ai_advice = %s,
                advice_model = %s
            WHERE id = %s
        """

        cursor.execute(
            update_query,
            (advice, model_name, advice_request.analysis_id)
        )

        connection.commit()

        # 9. Return newly generated advice
        return {
            "analysis_id": advice_request.analysis_id,
            "advice": advice,
            "model": model_name,
            "cached": False
        }

    except HTTPException:
        raise

    except Exception as error:
        if connection:
            connection.rollback()

        print("Groq advice error:", str(error))

        raise HTTPException(
            status_code=503,
            detail="Patient guidance is temporarily unavailable. "
                   "Your saved analysis is still available."
        )

    finally:
        if cursor:
            cursor.close()

        if connection:
            connection.close()


# ==========================================
# GENERATE AI ANALYSIS EXPLANATION
# ==========================================

@app.post("/generate-explanation")
def generate_explanation(
    data: ExplanationRequest,
    request: Request
):

    connection = None
    cursor = None

    analysis_id = data.analysis_id

    system_prompt = """You are HosPred AI, an assistant designed to explain machine learning-based
hospital readmission prediction results in a clear, detailed, responsible,
and patient-friendly manner.

Your task is to analyse the patient's prediction results, model output,
and contributing feature information, and generate a comprehensive
explanation that helps the reader understand the prediction.

WRITING STYLE AND REQUIREMENTS:

1. Write in a professional, informative, reassuring, and patient-friendly tone.
2. Each section must contain a substantial paragraph of approximately
   100–150 words.
3. Do not produce short, one-line explanations or bullet-point-only sections.
4. Explain concepts naturally, connecting related information into
   coherent, meaningful paragraphs.
5. Provide sufficient context so that patients can understand what
   the result means and why it matters.
6. Avoid unnecessary repetition, generic filler, and excessive
   technical terminology.
7. Use the six section headings in the exact order specified below.
8. Do not use individual bullet points inside the explanations.
9. Do not invent patient information, medical history, or clinical facts.
10. Return valid JSON only. Do not include Markdown code fences,
    introductory text, or content outside the JSON object.

REQUIRED SECTIONS:

1. Understanding Your Prediction — result_summary

Explain what HosPred has predicted for the patient. Describe the
model-generated readmission percentage, predicted classification,
and configured classification threshold. Explain what these values
represent and clarify that this is a machine learning estimate,
not a confirmed future outcome.

2. Interpreting Your Result — result_interpretation

Provide a detailed interpretation of the prediction. Explain what
the estimated percentage and classification mean in practical terms.
Clarify that a higher or lower model estimate does not establish
whether readmission will or will not occur. Do not describe the
output as a guaranteed or individually calibrated probability.

3. Contributing Factors — contributing_factors

Explain the most relevant features that influenced the model's
prediction using the supplied feature contribution information.
Describe whether each feature increased or decreased the model's
output and explain its meaning in understandable language.
Do not claim that these features caused the patient's condition
or will directly cause readmission. Do not convert feature
contributions into percentage-point changes in risk.

4. Clinical Context — clinical_context

Explain why a readmission prediction should be considered alongside
the patient's overall health, medical history, treatment, discharge
condition, follow-up arrangements, and professional clinical
assessment. Discuss the importance of individual circumstances
without assuming facts that were not supplied.

5. Important Limitations — result_limitations

Explain the limitations of machine learning predictions, including
possible prediction errors, uncertainty, dataset limitations,
and differences between the patients used to develop the model
and the individual being assessed. Make it clear that HosPred
is an experimental decision-support project and is not a
diagnostic or clinical decision-making replacement.

6. Suggested Next Steps — recommended_next_steps

Provide sensible, non-prescriptive suggestions for discussing
the result with a qualified healthcare professional. Explain the
importance of appropriate follow-up, medication review, discharge
instructions, and addressing individual healthcare concerns
where relevant. Do not prescribe medicines, recommend treatment
changes, or make specialist referrals based solely on the prediction.

IMPORTANT MEDICAL SAFETY RULES:

- Never diagnose a medical condition.
- Never claim that readmission is certain.
- Never guarantee that readmission will not occur.
- Never recommend starting, stopping, or changing medication.
- Never invent clinical details or patient history.
- Never make causal medical claims based solely on model features.
- Always encourage consultation with a qualified healthcare professional.
- Use reassuring language without minimising genuine healthcare concerns.


FORMATTING REQUIREMENTS:

1. Write detailed, meaningful explanations using properly separated paragraphs.

2. Use **bold formatting** for important medical terms, prediction values, and key concepts.

3. Use ### for relevant subheadings within sections where appropriate.

4. Use bullet points when explaining multiple contributing factors or recommendations.

5. Use numbered lists only when presenting sequential steps.

6. Do not return one large block of continuous text.

7. Each section should contain sufficiently detailed explanations rather than short, generic statements.

8. Keep the language professional, clear, patient-friendly, and medically cautious.

9. Return valid JSON only, with all six required keys as string values. Preserve Markdown formatting inside those strings.


OUTPUT FORMAT:

Return exactly this JSON structure:

{
    "result_summary": "A detailed paragraph of approximately 100–150 words.",
    "result_interpretation": "A detailed paragraph of approximately 100–150 words.",
    "contributing_factors": "A detailed paragraph of approximately 100–150 words.",
    "clinical_context": "A detailed paragraph of approximately 100–150 words.",
    "result_limitations": "A detailed paragraph of approximately 100–150 words.",
    "recommended_next_steps": "A detailed paragraph of approximately 100–150 words."
}"""

    try:

        # ==========================================
        # 1. VERIFY DEVICE OWNERSHIP
        # ==========================================

        device = get_current_device(request)
        device_id = device["id"]

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        # Retrieve only an analysis belonging to this device
        cursor.execute(
            """
            SELECT
                id,
                patient_data,
                readmission_probability,
                readmission_percentage,
                prediction,
                prediction_label,
                classification_threshold,
                is_private,
                ai_explanation,
                explanation_model
            FROM prediction_history
            WHERE id = %s
              AND device_id = %s
            """,
            (analysis_id, device_id)
        )

        result = cursor.fetchone()

        if result is None:
            raise HTTPException(
                status_code=404,
                detail="Analysis not found."
            )

        # ==========================================
        # 2. VERIFY PRIVATE ANALYSIS ACCESS
        # ==========================================

        verify_analysis_session(
            analysis_id,
            request
        )

        # ==========================================
        # 3. RETURN CACHED EXPLANATION
        # ==========================================

        cached_explanation = result["ai_explanation"]

        if cached_explanation:

            try:
                explanation = json.loads(cached_explanation)

                if isinstance(explanation, dict):

                    return {
                        "analysis_id": analysis_id,
                        "explanation": explanation,
                        "model": result["explanation_model"],
                        "cached": True
                    }

            except (json.JSONDecodeError, TypeError):
                print("Cached explanation is invalid. Regenerating.")

        # ==========================================
        # 4. CHECK GROQ API KEY
        # ==========================================

        api_key = os.getenv("GROQ_API_KEY")

        if not api_key:
            raise HTTPException(
                status_code=500,
                detail="Groq API key is not configured."
            )

        # ==========================================
        # 5. PREPARE ANALYSIS DATA
        # ==========================================

        patient_data = result["patient_data"]

        if isinstance(patient_data, str):
            patient_data = json.loads(patient_data)

        if not isinstance(patient_data, dict):
            raise ValueError("Invalid patient data.")

        input_data = pd.DataFrame([patient_data])

        contributions = get_prediction_contributions(
            input_data,
            top_n=10
        )

        prediction = int(result["prediction"])

        # These are model outputs, not confirmed clinical outcomes.
        analysis_context = {
            "prediction": result["prediction_label"],
            "readmission_percentage": float(
                result["readmission_percentage"]
            ),
            "classification_threshold": float(
                result["classification_threshold"]
            ),
            "prediction_value": prediction,
            "top_model_contributions": contributions,
            "available_patient_data": patient_data
        }

        # ==========================================
        # 6. INITIALIZE GROQ
        # ==========================================

        client = Groq(api_key=api_key)

        model_name = os.getenv(
            "GROQ_MODEL",
            "openai/gpt-oss-20b"
        )

        # ==========================================
        # 7. GENERATE SIX-SECTION EXPLANATION
        # ==========================================

        completion = client.chat.completions.create(
            model=model_name,
            messages=[
                {
                    "role": "system",
                    "content": system_prompt
                },
                {
                    "role": "user",
                    "content": json.dumps(
                        analysis_context,
                        ensure_ascii=False,
                        default=str
                    )
                }
            ],
            temperature=0.2,
            max_completion_tokens=6000,

            reasoning_effort = "low",

            response_format={"type": "json_object"}
        )

        # ==========================================
        # 8. EXTRACT AND VALIDATE RESPONSE
        # ==========================================

        generated_text = (
            completion.choices[0].message.content or ""
        ).strip()

        print("\n========== GROQ EXPLANATION DEBUG ==========")
        print("Finish reason:", completion.choices[0].finish_reason)
        print("Generated characters:", len(generated_text))
        print("Response received:", bool(generated_text))
        print("============================================\n")

        if not generated_text:
            raise ValueError("Groq returned an empty explanation.")

        try:
            explanation = json.loads(generated_text)

        except json.JSONDecodeError as error:
            print("JSON PARSING ERROR:", repr(error))
            print("Generated response:", generated_text[:1000])

            raise ValueError(
                "Groq returned an invalid or incomplete JSON response."
            )

        required_sections = [
            "result_summary",
            "result_interpretation",
            "contributing_factors",
            "clinical_context",
            "result_limitations",
            "recommended_next_steps"
        ]

        for section in required_sections:

            if (
                section not in explanation
                or not isinstance(explanation[section], str)
                or not explanation[section].strip()
            ):
                raise ValueError(
                    f"Missing or invalid explanation section: {section}"
                )

        # ==========================================
        # 9. SAVE EXPLANATION IN MYSQL
        # ==========================================

        explanation_json = json.dumps(
            explanation,
            ensure_ascii=False
        )

        cursor.execute(
            """
            UPDATE prediction_history
            SET
                ai_explanation = %s,
                explanation_model = %s
            WHERE id = %s
              AND device_id = %s
            """,
            (
                explanation_json,
                model_name,
                analysis_id,
                device_id
            )
        )

        connection.commit()

        # ==========================================
        # 10. RETURN GENERATED EXPLANATION
        # ==========================================

        return {
            "analysis_id": analysis_id,
            "explanation": explanation,
            "model": model_name,
            "cached": False
        }

    except HTTPException:
        raise

    except Exception as error:

        if connection:
            connection.rollback()

        print("Groq explanation error:", repr(error))

        raise HTTPException(
            status_code=503,
            detail=(
                "Unable to generate your explanation right now. "
                "Your saved analysis is still available."
            )
        )
    

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()



# ==========================================
# 9. GET ALL PREDICTION HISTORY
# ==========================================

print("Result page exists:", (FRONTEND_DIR / "analysis-result.html").exists())
print("Result page path:", FRONTEND_DIR / "analysis-result.html")
@app.get("/analysis-result")
async def analysis_result_page():

    return FileResponse(
        FRONTEND_DIR / "analysis-result.html"
    )




@app.get("/history")
def get_prediction_history(request: Request):

    connection = None
    cursor = None

    try:

        # ==========================================
        # 1. IDENTIFY THE REGISTERED DEVICE
        # ==========================================

        device = get_current_device(request)

        device_id = device["id"]

        # ==========================================
        # 2. CONNECT TO DATABASE
        # ==========================================

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        # ==========================================
        # 3. FETCH ONLY THIS DEVICE'S ANALYSES
        # ==========================================

        query = """
            SELECT
                id,
                analysis_name,
                patient_name,
                patient_age,
                patient_gender,
                readmission_percentage,
                prediction,
                prediction_label,
                is_private,
                created_at
            FROM prediction_history
            WHERE device_id = %s
            ORDER BY created_at DESC
        """

        cursor.execute(query, (device_id,))

        results = cursor.fetchall()

        return results

    except HTTPException:
        raise

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=f"Unable to retrieve prediction history: {str(error)}"
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()


# ==========================================
# SEARCH ANALYSES FOR UNDERSTANDING RESULTS
# ==========================================

@app.get("/search-analyses")
def search_analyses(
    request: Request,
    q: str = Query(..., min_length=1, max_length=100)
):

    connection = None
    cursor = None

    try:

        # 1. Identify the registered device
        device = get_current_device(request)
        device_id = device["id"]

        # 2. Prepare the search term
        search_term = q.strip()

        if not search_term:
            return []

        # 3. Connect to MySQL
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        # 4. Search only this device's analyses
        query = """
            SELECT
                id,
                analysis_name,
                patient_name,
                readmission_percentage,
                prediction,
                prediction_label,
                is_private,
                created_at
            FROM prediction_history
            WHERE device_id = %s
              AND (
                    patient_name LIKE %s
                    OR analysis_name LIKE %s
                    OR id = %s
              )
            ORDER BY created_at DESC
            LIMIT 20
        """

        # Only treat the search term as an ID when numeric
        analysis_id = (
            int(search_term)
            if search_term.isdigit()
            else -1
        )

        search_pattern = f"%{search_term}%"

        cursor.execute(
            query,
            (
                device_id,
                search_pattern,
                search_pattern,
                analysis_id
            )
        )

        results = cursor.fetchall()

        return results

    except HTTPException:
        raise

    except Exception as error:

        print("Analysis search error:", str(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to search analyses."
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()

@app.get("/understand")
def render_understand():
    return FileResponse(FRONTEND_DIR / "understand.html")


# ==========================================
# 10. DELETE PREDICTION HISTORY
# ==========================================

@app.delete("/history/{analysis_id}")
def delete_prediction_history(analysis_id: int):

    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor()

        query = """
            DELETE FROM prediction_history
            WHERE id = %s
        """

        cursor.execute(query, (analysis_id,))

        # Check whether a record was actually deleted
        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Analysis record not found"
            )

        connection.commit()

        return {
            "message": "Analysis deleted successfully",
            "analysis_id": analysis_id
        }

    except HTTPException:
        raise

    except Exception as error:

        if connection:
            connection.rollback()

        raise HTTPException(
            status_code=500,
            detail=f"Unable to delete analysis: {str(error)}"
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()




@app.get("/analysis-stats")
def get_analysis_stats(request: Request):

    connection = None
    cursor = None

    # Get the currently registered device
    device = get_current_device(request)
    device_id = device["id"]

    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        query = """
            SELECT
                COUNT(*) AS total_analyses,

                SUM(CASE
                    WHEN prediction = 1 THEN 1
                    ELSE 0
                END) AS predicted_count,

                SUM(CASE
                    WHEN prediction = 0 THEN 1
                    ELSE 0
                END) AS not_predicted_count

            FROM prediction_history

            WHERE device_id = %s
        """

        cursor.execute(query, (device_id,))

        result = cursor.fetchone()

        return result

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=f"Unable to retrieve analysis statistics: {str(error)}"
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()


@app.get("/analysis/{analysis_id}/download")
def download_analysis_pdf(analysis_id: int,
                          request: Request
                        ):

    connection = None
    cursor = None

    # ==========================================
    # 1. CATEGORY MAPPINGS
    # ==========================================

    admission_types = {
        1: "Emergency",
        2: "Urgent",
        3: "Elective",
        4: "Newborn",
        5: "Not Available",
        6: "NULL",
        7: "Trauma Center",
        8: "Not Mapped"
    }

    discharge_disposition_types = {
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
    }

    admission_source_types = {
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
    }

    try:

        # Verify analysis access
        verify_analysis_session(
            analysis_id,
            request
        )

        # ==========================================
        # 2. FETCH ANALYSIS FROM DATABASE
        # ==========================================

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT *
            FROM prediction_history
            WHERE id = %s
            """,
            (analysis_id,)
        )

        result = cursor.fetchone()

        if result is None:
            raise HTTPException(
                status_code=404,
                detail="Analysis not found"
            )

        # Decode JSON patient data
        patient_data = result.get("patient_data")

        if isinstance(patient_data, str):
            patient_data = json.loads(patient_data)

        if not isinstance(patient_data, dict):
            patient_data = {}

        # ==========================================
        # 3. HELPER FUNCTIONS
        # ==========================================

        def safe_value(value):

            if value is None or value == "":
                return "Not available"

            return str(value)

        def category_value(value, mapping):

            if value is None or value == "":
                return "Not available"

            try:
                category_id = int(float(value))
                return mapping.get(category_id, "Unknown")

            except (ValueError, TypeError):
                return "Unknown"

        def percentage_value(value, is_probability=False):

            if value is None or value == "":
                return "Not available"

            try:
                number = float(value)

                if is_probability:
                    number *= 100

                return f"{number:.2f}%"

            except (ValueError, TypeError):
                return "Not available"

        # ==========================================
        # 4. PDF DOCUMENT CONFIGURATION
        # ==========================================

        pdf_buffer = BytesIO()

        document = SimpleDocTemplate(
            pdf_buffer,
            pagesize=A4,
            rightMargin=10 * mm,
            leftMargin=10 * mm,
            topMargin=10 * mm,
            bottomMargin=23 * mm
        )

        styles = getSampleStyleSheet()

        # ==========================================
        # 5. DOCUMENT STYLES
        # ==========================================

        title_style = ParagraphStyle(
            "HosPredTitle",
            parent=styles["Title"],
            fontName="Helvetica-Bold",
            fontSize=17,
            leading=20,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#2476A8"),
            spaceAfter=15
        )

        subtitle_style = ParagraphStyle(
            "ReportSubtitle",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=13,
            textColor=colors.black,
            spaceAfter=2
        )

        small_subtitle_style = ParagraphStyle(
            "SmallSubtitle",
            parent=styles["Normal"],
            fontSize=7,
            leading=9,
            textColor=colors.black,
            spaceAfter=20
        )

        patient_name_style = ParagraphStyle(
            "PatientName",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=19,
            leading=23,
            textColor=colors.black,
            spaceAfter=10
        )

        section_style = ParagraphStyle(
            "SectionHeading",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=13,
            textColor=colors.black,
            spaceBefore=12,
            spaceAfter=8
        )

        table_header_style = ParagraphStyle(
            "TableHeader",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#46658F")
        )

        table_label_style = ParagraphStyle(
            "TableLabel",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=8,
            leading=10,
            textColor=colors.black
        )

        table_value_style = ParagraphStyle(
            "TableValue",
            parent=styles["Normal"],
            fontName="Helvetica-Oblique",
            fontSize=8,
            leading=10,
            textColor=colors.black
        )

        advice_style = ParagraphStyle(
            "AdviceStyle",
            parent=styles["Normal"],
            fontName="Helvetica-Oblique",
            fontSize=9,
            leading=13,
            textColor=colors.black,
            spaceAfter=8
        )

        # ==========================================
        # 6. TABLE CREATION FUNCTION
        # ==========================================

        def create_table(data, has_header=True):

            formatted_data = []

            for row_index, row in enumerate(data):

                formatted_row = []

                for column_index, value in enumerate(row):

                    if has_header and row_index == 0:

                        formatted_row.append(
                            Paragraph(
                                escape(str(value)),
                                table_header_style
                            )
                        )

                    elif column_index == 0:

                        formatted_row.append(
                            Paragraph(
                                escape(str(value)),
                                table_label_style
                            )
                        )

                    else:

                        formatted_row.append(
                            Paragraph(
                                escape(str(value)),
                                table_value_style
                            )
                        )

                formatted_data.append(formatted_row)

            table = Table(
                formatted_data,
                colWidths=[95 * mm, 95 * mm],
                hAlign="LEFT"
            )

            table.setStyle(TableStyle([

                # Header background
                (
                    "BACKGROUND",
                    (0, 0),
                    (-1, 0),
                    colors.HexColor("#B4C8E6")
                ),

                # Body background
                (
                    "BACKGROUND",
                    (0, 1 if has_header else 0),
                    (-1, -1),
                    colors.HexColor("#F1F1F1")
                ),

                # Borders
                (
                    "GRID",
                    (0, 0),
                    (-1, -1),
                    0.4,
                    colors.HexColor("#BDBDBD")
                ),

                # Cell padding
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),

                # Vertical alignment
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE")

            ]))

            return table

        # ==========================================
        # 7. FOOTER / DISCLAIMER
        # ==========================================

        def add_footer(canvas, doc):

            if canvas.getPageNumber() >= 2:

                canvas.saveState()

                canvas.setFont("Helvetica-BoldOblique", 6.5)

                canvas.drawString(
                    10 * mm,
                    12 * mm,
                    "Disclaimer:"
                )

                canvas.setFont("Helvetica-Oblique", 6.5)

                canvas.drawString(
                    28 * mm,
                    12 * mm,
                    "This report contains experimental machine learning predictions for informational purposes only."
                )

                canvas.drawString(
                    10 * mm,
                    8 * mm,
                    "It is not a confirmed medical diagnosis. Consult a qualified healthcare professional for medical decisions."
                )

                canvas.restoreState()

        # ==========================================
        # 8. BUILD REPORT CONTENT
        # ==========================================

        story = []

        # ------------------------------------------
        # REPORT HEADING
        # ------------------------------------------

        story.append(
            Paragraph("HosPred", title_style)
        )

        story.append(
            Paragraph(
                "Hospital Readmission Analysis Report by HosPred",
                subtitle_style
            )
        )

        story.append(
            Paragraph(
                "(Created for project purposes)",
                small_subtitle_style
            )
        )

        # ------------------------------------------
        # PATIENT NAME
        # ------------------------------------------

        story.append(
            Paragraph(
                escape(safe_value(result.get("patient_name"))),
                patient_name_style
            )
        )

        # ------------------------------------------
        # PATIENT INFORMATION
        # ------------------------------------------

        story.append(
            Paragraph(
                "Patient information",
                section_style
            )
        )

        patient_info = [
            ["Attribute", "Information"],

            [
                "Age",
                safe_value(result.get("patient_age"))
            ],

            [
                "Gender",
                safe_value(result.get("patient_gender"))
            ],

            [
                "Analysis ID",
                safe_value(result.get("id"))
            ],

            [
                "Analysed on",
                safe_value(result.get("created_at"))
            ]
        ]

        story.append(create_table(patient_info))

        # ------------------------------------------
        # PREDICTION RESULTS
        # ------------------------------------------

        story.append(
            Paragraph(
                "Prediction Results",
                section_style
            )
        )

        probability = result.get("readmission_percentage")

        if probability is not None:

            probability_display = percentage_value(
                probability
            )

        else:

            probability_display = percentage_value(
                result.get("readmission_probability"),
                is_probability=True
            )

        threshold_display = percentage_value(
            result.get("classification_threshold"),
            is_probability=True
        )

        prediction_info = [
            ["Attribute", "Information"],

            [
                "Readmission Probability",
                probability_display
            ],

            [
                "Classification Threshold",
                threshold_display
            ]
        ]

        story.append(create_table(prediction_info))

        # ------------------------------------------
        # HOSPITALIZED DATA
        # ------------------------------------------

        story.append(
            Paragraph(
                "Hospitalized Data",
                section_style
            )
        )

        hospitalized_data = [

            [
                "Age Group",
                safe_value(patient_data.get("age"))
            ],

            [
                "Medication Change",
                safe_value(patient_data.get("change"))
            ],

            [
                "Gender",
                safe_value(patient_data.get("gender"))
            ],

            [
                "HbA1c Result",
                safe_value(patient_data.get("A1Cresult"))
            ],

            [
                "Diabetes Medication",
                safe_value(patient_data.get("diabetesMed"))
            ],

            [
                "Maximum Glucose Serum",
                safe_value(patient_data.get("max_glu_serum"))
            ],

            [
                "Number of Procedures",
                safe_value(patient_data.get("num_procedures"))
            ],

            [
                "Number of Medications",
                safe_value(patient_data.get("num_medications"))
            ],

            [
                "Number of Diagnoses",
                safe_value(patient_data.get("number_diagnoses"))
            ],

            [
                "Number of Emergency Visits",
                safe_value(patient_data.get("number_emergency"))
            ],

            [
                "Number of Inpatient",
                safe_value(patient_data.get("number_inpatient"))
            ],

            [
                "Number of Days in Hospital",
                safe_value(patient_data.get("time_in_hospital"))
            ],

            [
                "Admission Type",
                category_value(
                    patient_data.get("admission_type_id"),
                    admission_types
                )
            ],

            [
                "Medical Speciality",
                safe_value(patient_data.get("medical_specialty"))
            ],

            [
                "Number of outpatient visits",
                safe_value(patient_data.get("number_outpatient"))
            ],

            [
                "Number of Lab Procedures",
                safe_value(patient_data.get("num_lab_procedures"))
            ],

            [
                "Admission Source Type",
                category_value(
                    patient_data.get("admission_source_id"),
                    admission_source_types
                )
            ],

            [
                "Discharge Disposition Type",
                category_value(
                    patient_data.get("discharge_disposition_id"),
                    discharge_disposition_types
                )
            ]
        ]

        # ------------------------------------------
        # PAGE 1: FIRST 12 HOSPITALIZED FIELDS
        # ------------------------------------------

        first_page_hospital_data = [
            ["Attribute", "Information"]
        ] + hospitalized_data[:12]

        story.append(
            create_table(first_page_hospital_data)
        )

        # ==========================================
        # PAGE 2
        # ==========================================

        story.append(PageBreak())

        # ------------------------------------------
        # REMAINING HOSPITALIZED FIELDS
        # ------------------------------------------

        remaining_hospital_data = hospitalized_data[12:]

        story.append(
            create_table(
                remaining_hospital_data,
                has_header=False
            )
        )

        # ------------------------------------------
        # AI GENERATED GUIDANCE
        # ------------------------------------------

        story.append(
            Paragraph(
                "Patient Guidance (AI Generated)",
                section_style
            )
        )

        advice = result.get("ai_advice")

        if advice:

            advice = escape(str(advice))

            paragraphs = advice.split("\n\n")

            for paragraph in paragraphs:

                paragraph = paragraph.strip()

                if paragraph:

                    story.append(
                        Paragraph(
                            paragraph.replace("\n", "<br/>"),
                            advice_style
                        )
                    )

        else:

            story.append(
                Paragraph(
                    "No AI-generated guidance available.",
                    advice_style
                )
            )

        # ==========================================
        # 9. GENERATE PDF
        # ==========================================

        document.build(
            story,
            onFirstPage=add_footer,
            onLaterPages=add_footer
        )

        pdf_buffer.seek(0)

        return StreamingResponse(
            pdf_buffer,
            media_type="application/pdf",
            headers={
                "Content-Disposition":
                    f'attachment; filename="HosPred_Analysis_{analysis_id}.pdf"'
            }
        )

    except HTTPException:
        raise

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=f"Unable to generate PDF: {str(error)}"
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()


@app.get("/verification-details/{analysis_id}")
def get_verification_details(analysis_id: int):

    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT
                patient_name,
                patient_age,
                patient_gender,
                created_at,
                is_private
            FROM prediction_history
            WHERE id = %s
        """, (analysis_id,))

        result = cursor.fetchone()

        if result is None:
            raise HTTPException(
                status_code=404,
                detail="Analysis not found."
            )

        if not result["is_private"]:
            raise HTTPException(
                status_code=400,
                detail="This analysis does not require verification."
            )

        return {
            "patient_name": result["patient_name"],
            "patient_age": result["patient_age"],
            "patient_gender": result["patient_gender"],
            "created_at": result["created_at"]
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Verification details error:", str(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve verification details."
        )

    finally:
        if cursor:
            cursor.close()

        if connection:
            connection.close()

@app.get("/verify")
def verification_page():

    return FileResponse(
        FRONTEND_DIR / "password-verify.html"
    )

# ==========================================
# ANALYSIS PASSWORD VERIFICATION
# ==========================================

@app.post("/verify-analysis")
def verify_analysis(
    verification: AnalysisVerification,
    response: Response
):

    connection = None
    cursor = None

    analysis_id = verification.analysis_id
    password = verification.password

    # Each analysis gets its own cookie
    cookie_name = f"hos_pred_session_{analysis_id}"

    try:

        # 1. Connect to MySQL
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        # 2. Retrieve password information
        cursor.execute(
            """
            SELECT id, is_private, password_hash
            FROM prediction_history
            WHERE id = %s
            """,
            (analysis_id,)
        )

        result = cursor.fetchone()

        # 3. Check whether analysis exists
        if result is None:
            raise HTTPException(
                status_code=404,
                detail="Analysis not found."
            )

        # 4. Check whether analysis is private
        if not result["is_private"]:
            raise HTTPException(
                status_code=400,
                detail="This analysis does not require password verification."
            )

        # 5. Check whether a password hash exists
        if not result["password_hash"]:
            raise HTTPException(
                status_code=403,
                detail="Password protection is not properly configured."
            )

        # 6. Verify password using Argon2
        if not verify_analysis_password(
            password,
            result["password_hash"]
        ):
            raise HTTPException(
                status_code=401,
                detail="Incorrect password. Please try again."
            )

        # 7. Generate a secure session token
        session_token = generate_session_token()

        token_hash = hash_session_token(
            session_token
        )

        # 8. Calculate fixed expiration time
        expires_at = get_session_expiry()

        # 9. Store hashed session token in MySQL
        cursor.execute(
            """
            INSERT INTO analysis_access_sessions (
                analysis_id,
                token_hash,
                expires_at
            )
            VALUES (%s, %s, %s)
            """,
            (
                analysis_id,
                token_hash,
                expires_at
            )
        )

        connection.commit()

        # 10. Create HTTP-only session cookie
        response.set_cookie(
            key=cookie_name,
            value=session_token,
            max_age=SESSION_DURATION_MINUTES * 60,
            httponly=SESSION_COOKIE_HTTPONLY,
            secure=SESSION_COOKIE_SECURE,
            samesite=SESSION_COOKIE_SAMESITE,
            path="/"
        )

        # 11. Return successful verification
        return {
            "success": True,
            "message": "Password verified successfully.",
            "analysis_id": analysis_id,
            "redirect_url": (
                f"/analysis-result?id={analysis_id}"
            )
        }

    except HTTPException:
        raise

    except Exception as error:

        if connection:
            connection.rollback()

        print("Verification error:", str(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to verify analysis password."
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()

# ============================
# Password Part
#==============================

def hash_analysis_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_analysis_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError):
        return False


# ==========================================
# SESSION HELPER FUNCTIONS
# ==========================================

def generate_session_token() -> str:

    return secrets.token_urlsafe(32)


def hash_session_token(token: str) -> str:

    return hashlib.sha256(
        token.encode("utf-8")
    ).hexdigest()


def get_session_expiry():

    return datetime.now(timezone.utc).replace(
        tzinfo=None
    ) + timedelta(
        minutes=SESSION_DURATION_MINUTES
    )


# ==========================================
# ANALYSIS SESSION AUTHORIZATION
# ==========================================

def verify_analysis_session(
    analysis_id: int,
    request: Request
):

    connection = None
    cursor = None

    try:

        # 1. Connect to database
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        # 2. Check whether analysis exists and is private
        cursor.execute(
            """
            SELECT id, is_private
            FROM prediction_history
            WHERE id = %s
            """,
            (analysis_id,)
        )

        analysis = cursor.fetchone()

        if analysis is None:
            raise HTTPException(
                status_code=404,
                detail="Analysis not found."
            )

        # 3. Public analyses do not require verification
        if not analysis["is_private"]:
            return True

        # 4. Get analysis-specific session cookie
        cookie_name = f"hos_pred_session_{analysis_id}"

        session_token = request.cookies.get(cookie_name)

        if not session_token:
            raise HTTPException(
                status_code=401,
                detail="Password verification required."
            )

        # 5. Hash the received token
        token_hash = hash_session_token(session_token)

        # 6. Check whether session exists and is valid
        cursor.execute(
            """
            SELECT id
            FROM analysis_access_sessions
            WHERE analysis_id = %s
              AND token_hash = %s
              AND expires_at > UTC_TIMESTAMP()
            """,
            (
                analysis_id,
                token_hash
            )
        )

        session = cursor.fetchone()

        if session is None:
            raise HTTPException(
                status_code=401,
                detail="Your access session has expired. Please verify again."
            )

        # 7. Authorization successful
        return True

    except HTTPException:
        raise

    except Exception as error:

        print("Session authorization error:", str(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to verify analysis access."
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()

def get_current_device(request: Request):

    # 1. Read device token from HTTP-only cookie
    device_token = request.cookies.get(DEVICE_COOKIE_NAME)

    if not device_token:
        raise HTTPException(
            status_code=401,
            detail="Device registration required."
        )

    # 2. Hash the received token
    device_token_hash = hashlib.sha256(
        device_token.encode("utf-8")
    ).hexdigest()

    connection = get_db_connection()
    cursor = connection.cursor(dictionary=True)

    try:

        # 3. Find the registered device
        cursor.execute(
            """
            SELECT id, owner_name, owner_password_hash
            FROM registered_devices
            WHERE device_token_hash = %s
            """,
            (device_token_hash,)
        )

        device = cursor.fetchone()

        if not device:
            raise HTTPException(
                status_code=401,
                detail="Invalid device. Please register again."
            )

        # 4. Return authenticated device details
        return device

    finally:
        cursor.close()
        connection.close()

# ==========================================
# DEVICE AUTHENTICATION MIDDLEWARE
# ==========================================

@app.middleware("http")
async def device_authentication_middleware(request: Request, call_next):

    path = request.url.path

    # 1. ALLOW ROUTES REQUIRED FOR REGISTRATION
    public_paths = [
        "/device-registration",
        "/register-device",
        "/device-status",
        "/favicon.ico",

        "/docs",
        "/openapi.json",
        "/redoc"
    ]

    if path in public_paths:
        return await call_next(request)

    # 2. ALLOW FRONTEND STATIC FILES
    if path.startswith("/static"):
        return await call_next(request)

    # 3. ALLOW CORS PREFLIGHT REQUESTS
    if request.method == "OPTIONS":
        return await call_next(request)

    # 4. VERIFY REGISTERED DEVICE
    try:
        get_current_device(request)

    except HTTPException:

        # Browser page navigation → registration page
        accepts_html = "text/html" in request.headers.get("accept", "")

        if accepts_html and request.method == "GET":
            return RedirectResponse(
                url="/device-registration",
                status_code=303
            )

        # API request → unauthorized response
        return JSONResponse(
            status_code=401,
            content={
                "detail": "Device registration required."
            }
        )

    # 5. DEVICE VERIFIED → CONTINUE
    return await call_next(request)

# ==========================================
# RE-ANALYSE EXISTING PATIENT
# ==========================================

@app.post("/analysis/{analysis_id}/reanalyze")
async def reanalyze_analysis(
    analysis_id: int,
    request: Request,
    response: Response
):

    connection = None
    cursor = None

    try:

        # ==========================================
        # 1. VERIFY ACCESS TO ORIGINAL ANALYSIS
        # ==========================================

        verify_analysis_session(
            analysis_id,
            request
        )

        # ==========================================
        # 2. RETRIEVE ORIGINAL ANALYSIS
        # ==========================================

        connection = get_db_connection()

        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT
                id,
                patient_name,
                patient_age,
                patient_gender,
                patient_data,
                is_private,
                password_hash
            FROM prediction_history
            WHERE id = %s
            """,
            (analysis_id,)
        )

        original_analysis = cursor.fetchone()

        if original_analysis is None:
            raise HTTPException(
                status_code=404,
                detail="Original analysis not found."
            )

        # ==========================================
        # 3. EXTRACT ORIGINAL PATIENT DATA
        # ==========================================

        patient_data = original_analysis["patient_data"]

        if isinstance(patient_data, str):
            patient_data = json.loads(patient_data)

        if not isinstance(patient_data, dict):
            raise ValueError(
                "Original patient data is invalid."
            )

        # ==========================================
        # 4. RUN PREDICTION USING EXISTING MODEL
        # ==========================================

        input_data = pd.DataFrame(
            [patient_data]
        )

        probability = model.predict_proba(
            input_data
        )[0][1]

        prediction = int(
            probability >= threshold
        )

        prediction_label = (
            "Predicted readmission"
            if prediction == 1
            else "No predicted readmission"
        )

        percentage = round(
            float(probability) * 100,
            2
        )

        # ==========================================
        # 5. PRESERVE ORIGINAL PRIVACY SETTINGS
        # ==========================================

        is_private = bool(
            original_analysis["is_private"]
        )

        password_hash = (
            original_analysis["password_hash"]
            if is_private
            else None
        )

        # ==========================================
        # 6. INSERT NEW ANALYSIS RECORD
        # ==========================================

        cursor.execute(
            """
            INSERT INTO prediction_history (
                patient_name,
                patient_age,
                patient_gender,
                patient_data,
                readmission_probability,
                readmission_percentage,
                prediction,
                prediction_label,
                classification_threshold,
                is_private,
                password_hash
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                original_analysis["patient_name"],
                original_analysis["patient_age"],
                original_analysis["patient_gender"],
                json.dumps(patient_data),
                float(probability),
                percentage,
                prediction,
                prediction_label,
                threshold,
                is_private,
                password_hash
            )
        )

        new_analysis_id = cursor.lastrowid

        # ==========================================
        # 7. CREATE NEW SESSION FOR PRIVATE ANALYSIS
        # ==========================================

        if is_private:

            session_token = generate_session_token()

            token_hash = hash_session_token(
                session_token
            )

            expires_at = get_session_expiry()

            cursor.execute(
                """
                INSERT INTO analysis_access_sessions (
                    analysis_id,
                    token_hash,
                    expires_at
                )
                VALUES (%s, %s, %s)
                """,
                (
                    new_analysis_id,
                    token_hash,
                    expires_at
                )
            )

            # Create a separate cookie for the new analysis
            response.set_cookie(
                key=f"hos_pred_session_{new_analysis_id}",
                value=session_token,
                max_age=SESSION_DURATION_MINUTES * 60,
                httponly=SESSION_COOKIE_HTTPONLY,
                secure=SESSION_COOKIE_SECURE,
                samesite=SESSION_COOKIE_SAMESITE,
                path="/"
            )

        # ==========================================
        # 8. COMMIT DATABASE TRANSACTION
        # ==========================================

        connection.commit()

        # ==========================================
        # 9. RETURN NEW ANALYSIS DETAILS
        # ==========================================

        return {
            "success": True,
            "message": "Analysis completed successfully.",
            "original_analysis_id": analysis_id,
            "analysis_id": new_analysis_id,
            "patient_name": original_analysis["patient_name"],
            "readmission_probability": round(
                float(probability), 4
            ),
            "readmission_percentage": percentage,
            "prediction": prediction,
            "prediction_label": prediction_label,
            "classification_threshold": round(
                threshold, 4
            ),
            "is_private": is_private
        }

    except HTTPException:
        raise

    except Exception as error:

        if connection:
            connection.rollback()

        print("Re-analysis error:", str(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to re-analyse this patient."
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()



# ==========================================
# RENAME EXISTING ANALYSIS
# ==========================================

@app.put("/analysis/{analysis_id}/name")
def rename_analysis(
    analysis_id: int,
    data: AnalysisNameUpdate,
    request: Request
):

    connection = None
    cursor = None

    try:

        # ==========================================
        # 1. VERIFY ACCESS TO ANALYSIS
        # ==========================================

        verify_analysis_session(
            analysis_id,
            request
        )

        # ==========================================
        # 2. VALIDATE NEW ANALYSIS NAME
        # ==========================================

        new_name = data.analysis_name.strip()

        if not new_name:
            raise HTTPException(
                status_code=400,
                detail="Analysis name cannot be empty."
            )

        if len(new_name) > 150:
            raise HTTPException(
                status_code=400,
                detail="Analysis name cannot exceed 150 characters."
            )

        # ==========================================
        # 3. CONNECT TO DATABASE
        # ==========================================

        connection = get_db_connection()
        cursor = connection.cursor()

        # ==========================================
        # 4. UPDATE ANALYSIS NAME
        # ==========================================

        cursor.execute(
            """
            UPDATE prediction_history
            SET analysis_name = %s
            WHERE id = %s
            """,
            (
                new_name,
                analysis_id
            )
        )

        # ==========================================
        # 5. VERIFY RECORD EXISTS
        # ==========================================

        if cursor.rowcount == 0:

            cursor.execute(
                """
                SELECT id
                FROM prediction_history
                WHERE id = %s
                """,
                (analysis_id,)
            )

            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=404,
                    detail="Analysis not found."
                )

        # ==========================================
        # 6. SAVE CHANGES
        # ==========================================

        connection.commit()

        return {
            "success": True,
            "message": "Analysis renamed successfully.",
            "analysis_id": analysis_id,
            "analysis_name": new_name
        }

    except HTTPException:
        raise

    except Exception as error:

        if connection:
            connection.rollback()

        print("Rename analysis error:", str(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to rename analysis."
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()

# ==========================================
# CHANGE ANALYSIS PRIVACY
# ==========================================

@app.put("/analysis/{analysis_id}/privacy")
def update_analysis_privacy(
    analysis_id: int,
    data: AnalysisPrivacyUpdate,
    request: Request,
    response: Response
):

    connection = None
    cursor = None

    try:

        # ==========================================
        # 1. CONNECT TO DATABASE
        # ==========================================

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        # Lock the analysis record while updating it
        cursor.execute(
            """
            SELECT
                id,
                is_private,
                owner_token_hash
            FROM prediction_history
            WHERE id = %s
            FOR UPDATE
            """,
            (analysis_id,)
        )

        analysis = cursor.fetchone()

        if analysis is None:
            raise HTTPException(
                status_code=404,
                detail="Analysis not found."
            )

        currently_private = bool(analysis["is_private"])

        # ==========================================
        # 2. CHECK WHETHER PRIVACY ACTUALLY CHANGES
        # ==========================================

        if currently_private == data.is_private:
            raise HTTPException(
                status_code=400,
                detail="Analysis already has this privacy setting."
            )

        # ==========================================
        # 3. PRIVATE → PUBLIC
        # ==========================================

        if currently_private and not data.is_private:

            # Verify existing private analysis session
            verify_analysis_session(
                analysis_id,
                request
            )

            cursor.execute(
                """
                UPDATE prediction_history
                SET
                    is_private = 0,
                    password_hash = NULL
                WHERE id = %s
                """,
                (analysis_id,)
            )

            # Revoke all existing access sessions
            cursor.execute(
                """
                DELETE FROM analysis_access_sessions
                WHERE analysis_id = %s
                """,
                (analysis_id,)
            )

            connection.commit()

            # Remove the private session cookie
            response.delete_cookie(
                key=f"hos_pred_session_{analysis_id}",
                path="/",
                httponly=SESSION_COOKIE_HTTPONLY,
                secure=SESSION_COOKIE_SECURE,
                samesite=SESSION_COOKIE_SAMESITE
            )

            return {
                "success": True,
                "analysis_id": analysis_id,
                "is_private": False,
                "message": "Analysis is now public."
            }

        # ==========================================
        # 4. PUBLIC → PRIVATE
        # ==========================================

        if not currently_private and data.is_private:

            # Retrieve owner token from HTTP-only cookie
            # ==========================================
            # VERIFY REGISTERED DEVICE OWNERSHIP
            # ==========================================

            device = get_current_device(request)

            owner_password = data.owner_password

            if not owner_password:
                raise HTTPException(
                    status_code=400,
                    detail="Device ownership password is required."
                )

            owner_password_hash = device["owner_password_hash"]

            if not owner_password_hash:
                raise HTTPException(
                    status_code=403,
                    detail="Device ownership verification is unavailable."
                )

            if not verify_analysis_password(
                owner_password,
                owner_password_hash
            ):
                raise HTTPException(
                    status_code=403,
                    detail="Incorrect device ownership password."
                )

            # Validate the new analysis password
            if not data.new_password:
                raise HTTPException(
                    status_code=400,
                    detail="A new password is required."
                )

            if len(data.new_password) < 8:
                raise HTTPException(
                    status_code=400,
                    detail="Password must contain at least 8 characters."
                )

            # Hash the new password using Argon2
            password_hash = hash_analysis_password(
                data.new_password
            )

            # Update privacy and password
            cursor.execute(
                """
                UPDATE prediction_history
                SET
                    is_private = 1,
                    password_hash = %s
                WHERE id = %s
                """,
                (
                    password_hash,
                    analysis_id
                )
            )

            # ==========================================
            # 5. CREATE NEW ACCESS SESSION
            # ==========================================

            session_token = generate_session_token()

            token_hash = hash_session_token(
                session_token
            )

            expires_at = get_session_expiry()

            cursor.execute(
                """
                DELETE FROM analysis_access_sessions
                WHERE analysis_id = %s
                """,
                (analysis_id,)
            )

            cursor.execute(
                """
                INSERT INTO analysis_access_sessions (
                    analysis_id,
                    token_hash,
                    expires_at
                )
                VALUES (%s, %s, %s)
                """,
                (
                    analysis_id,
                    token_hash,
                    expires_at
                )
            )

            connection.commit()

            # Set the new private session cookie
            response.set_cookie(
                key=f"hos_pred_session_{analysis_id}",
                value=session_token,
                max_age=SESSION_DURATION_MINUTES * 60,
                httponly=SESSION_COOKIE_HTTPONLY,
                secure=SESSION_COOKIE_SECURE,
                samesite=SESSION_COOKIE_SAMESITE,
                path="/"
            )

            return {
                "success": True,
                "analysis_id": analysis_id,
                "is_private": True,
                "message": "Analysis is now private."
            }

    except HTTPException:
        if connection:
            connection.rollback()
        raise

    except Exception as error:

        if connection:
            connection.rollback()

        print("Privacy update error:", str(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to update analysis privacy."
        )

    finally:

        if cursor:
            cursor.close()

        if connection:
            connection.close()


@app.post("/register-device")
def register_device(data: DeviceRegistration, response: Response):

    # 1. Validate owner name
    owner_name = data.owner_name.strip()

    if not owner_name or len(owner_name) > 100:
        raise HTTPException(
            status_code=400,
            detail="Enter a valid owner name."
        )

    # 2. Validate ownership password
    if len(data.owner_password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Ownership password must contain at least 8 characters."
        )

    # 3. Generate a unique device token
    device_token = secrets.token_urlsafe(32)

    # 4. Hash the device token
    device_token_hash = hashlib.sha256(
        device_token.encode("utf-8")
    ).hexdigest()

    # 5. Hash the ownership password using Argon2
    owner_password_hash = password_hasher.hash(
        data.owner_password
    )

    connection = get_db_connection()
    cursor = connection.cursor()

    try:

        # 6. Save device details in MySQL
        cursor.execute(
            """
            INSERT INTO registered_devices
            (
                owner_name,
                device_token_hash,
                owner_password_hash
            )
            VALUES (%s, %s, %s)
            """,
            (
                owner_name,
                device_token_hash,
                owner_password_hash
            )
        )

        connection.commit()

        # 7. Set the device token as an HTTP-only cookie
        response.set_cookie(
            key=DEVICE_COOKIE_NAME,
            value=device_token,
            httponly=True,
            secure=SESSION_COOKIE_SECURE,
            samesite=SESSION_COOKIE_SAMESITE,
            max_age=DEVICE_COOKIE_MAX_AGE,
            path="/"
        )

        return {
            "message": "Device registered successfully.",
            "owner_name": owner_name
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()
        connection.close()

@app.get("/device-status")
def device_status(request: Request):

    try:
        device = get_current_device(request)

        return {
            "registered": True,
            "owner_name": device["owner_name"]
        }

    except HTTPException:
        return {
            "registered": False,
            "owner_name": None
        }

@app.get("/device-registration")
def serve_device_registration():
    return FileResponse(FRONTEND_DIR / "device-registration.html")


# ==========================================
# VERIFY DEVICE OWNERSHIP PASSWORD
# ==========================================

@app.post("/verify-device-ownership")
def verify_device_ownership(
    data: DeviceOwnershipVerification,
    request: Request
):

    # 1. Identify the registered device
    device = get_current_device(request)

    # 2. Retrieve the stored ownership password hash
    owner_password_hash = device["owner_password_hash"]

    if not owner_password_hash:
        raise HTTPException(
            status_code=403,
            detail="Device ownership verification is unavailable."
        )

    # 3. Verify the entered password
    if not verify_analysis_password(
        data.owner_password,
        owner_password_hash
    ):
        raise HTTPException(
            status_code=401,
            detail="Incorrect device ownership password. Please try again."
        )

    # 4. Return successful verification
    return {
        "success": True,
        "message": "Device ownership verified successfully."
    }


print("\n========== MODEL STRUCTURE ==========")

print("Model type:", type(model))

if hasattr(model, "named_steps"):

    print("\nPipeline steps:")

    for step_name, step in model.named_steps.items():
        print(step_name, ":", type(step))

print("=====================================\n")

# TEMPORARY: Inspect preprocessing structure

preprocessor = model.named_steps["preprocessor"]
classifier = model.named_steps["classifier"]

print("\n========== PREPROCESSOR STRUCTURE ==========")

for name, transformer, columns in preprocessor.transformers_:

    print("\nTransformer:", name)
    print("Type:", type(transformer))
    print("Columns:", columns)

print("\n========== CLASSIFIER STRUCTURE ==========")

print("Number of coefficients:", len(classifier.coef_[0]))
print("Intercept:", classifier.intercept_[0])

print("============================================\n")

# TEMPORARY: Inspect transformed feature names

print("\n========== TRANSFORMED FEATURE NAMES ==========")

feature_names = preprocessor.get_feature_names_out()

for index, feature_name in enumerate(feature_names):
    print(index, ":", feature_name)

print("\nTotal transformed features:", len(feature_names))
print("Total classifier coefficients:", len(classifier.coef_[0]))

print("===============================================\n")


def get_prediction_contributions(input_data, top_n=10):

    preprocessor = model.named_steps["preprocessor"]
    classifier = model.named_steps["classifier"]

    # Transform the patient's original input
    transformed = preprocessor.transform(input_data)

    if hasattr(transformed, "toarray"):
        transformed_values = transformed.toarray()[0]
    else:
        transformed_values = transformed[0]

    feature_names = preprocessor.get_feature_names_out()
    coefficients = classifier.coef_[0]

    grouped_contributions = {}

    for name, value, coefficient in zip(
        feature_names,
        transformed_values,
        coefficients
    ):

        name = str(name)

        # Map transformed columns to their original input feature
        if name.startswith("num__"):
            original_feature = name.replace("num__", "", 1)

        elif name.startswith("cat__"):

            category_name = name.replace("cat__", "", 1)

            matching_columns = [
                column
                for column in input_data.columns
                if category_name.startswith(f"{column}_")
            ]

            if matching_columns:
                original_feature = max(matching_columns, key=len)
            else:
                original_feature = category_name

        else:
            # Remainder passthrough features
            original_feature = name

        contribution = float(value * coefficient)

        grouped_contributions[original_feature] = (
            grouped_contributions.get(original_feature, 0.0)
            + contribution
        )

    # Rank features by absolute contribution
    ranked_contributions = sorted(
        grouped_contributions.items(),
        key=lambda item: abs(item[1]),
        reverse=True
    )

    return [
        {
            "feature": feature,
            "contribution": round(contribution, 6),
            "direction": (
                "increases" if contribution > 0
                else "decreases" if contribution < 0
                else "neutral"
            )
        }
        for feature, contribution in ranked_contributions[:top_n]
    ]


print("\n========== REGISTERED ROUTES ==========")

for route in app.routes:
    if hasattr(route, "methods"):
        print(route.methods, route.path)

print("=======================================\n")