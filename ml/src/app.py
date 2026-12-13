from fastapi import FastAPI,HTTPException
from pydantic import BaseModel,Field
from .predict import predict,load_model,ModelLoadError
app=FastAPI(title='Krishi Mitra ML Service',version='1.0.0')
class Features(BaseModel):
    N:float=Field(ge=0,le=300);P:float=Field(ge=0,le=300);K:float=Field(ge=0,le=300);temperature:float=Field(ge=-10,le=60);humidity:float=Field(ge=0,le=100);ph:float=Field(ge=0,le=14);rainfall:float=Field(ge=0,le=5000)
@app.get('/health')
def health():
    try:load_model();return {'status':'ok','model_available':True}
    except (FileNotFoundError,ModelLoadError):return {'status':'degraded','model_available':False}
@app.post('/predict')
def recommendation(features:Features):
    try:return predict(features.model_dump())
    except (FileNotFoundError,ModelLoadError):raise HTTPException(503,'Crop prediction model is not ready. Please try again later.')
    except ValueError as e:raise HTTPException(422,str(e))
