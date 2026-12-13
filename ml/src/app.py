import math
import os
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel,Field
from .predict import predict, load_model, ModelLoadError
from .preprocess import validate_features

READINESS_INPUT = {
    'N': 80, 'P': 40, 'K': 40, 'temperature': 25,
    'humidity': 70, 'ph': 6.5, 'rainfall': 100,
}


def documentation_enabled():
    configured = os.getenv('ML_DOCS_ENABLED')
    if configured is not None:
        return configured.strip().lower() in {'1', 'true', 'yes', 'on'}
    return os.getenv('ML_ENV', 'development').strip().lower() not in {'production', 'prod'}


def create_app():
    docs_url = '/docs' if documentation_enabled() else None
    redoc_url = '/redoc' if documentation_enabled() else None
    openapi_url = '/openapi.json' if documentation_enabled() else None
    return FastAPI(
        title='Krishi Mitra ML Service',
        version='1.0.0',
        docs_url=docs_url,
        redoc_url=redoc_url,
        openapi_url=openapi_url,
    )


app = create_app()

class Features(BaseModel):
    N:float=Field(ge=0,le=300);P:float=Field(ge=0,le=300);K:float=Field(ge=0,le=300);temperature:float=Field(ge=-10,le=60);humidity:float=Field(ge=0,le=100);ph:float=Field(ge=0,le=14);rainfall:float=Field(ge=0,le=5000)


def check_model_readiness():
    model = load_model()
    probabilities = model.predict_proba(validate_features(READINESS_INPUT))
    classes = getattr(model, 'classes_', None)
    if classes is None or len(classes) < 3 or len(probabilities) != 1:
        raise ValueError('Loaded model did not produce a valid readiness prediction')
    scores = probabilities[0]
    if len(scores) != len(classes) or any(
        not math.isfinite(float(score)) or not 0 <= float(score) <= 1
        for score in scores
    ):
        raise ValueError('Loaded model did not produce valid readiness scores')


@app.get('/health')
def health():
    try:
        check_model_readiness()
    except Exception:
        raise HTTPException(
            status_code=503,
            detail='Trained crop prediction model is unavailable or not ready.',
        ) from None
    return {'status': 'ok', 'model_available': True}


@app.post('/predict')
def recommendation(features:Features):
    try:return predict(features.model_dump())
    except (FileNotFoundError,ModelLoadError):raise HTTPException(503,'Crop prediction model is not ready. Please try again later.')
    except ValueError as e:raise HTTPException(422,str(e))
