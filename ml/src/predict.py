from pathlib import Path
import joblib
from .preprocess import validate_features
from .explain import explain
MODEL_PATH=Path(__file__).resolve().parents[1]/'models'/'crop_model.joblib'
class ModelLoadError(RuntimeError):
    """The saved model artifact is missing or unusable."""

def load_model(path=MODEL_PATH):
    if not Path(path).exists(): raise FileNotFoundError('Trained model not found. Add a documented crop dataset and run ml/src/train.py.')
    try:
        model=joblib.load(path)
        if not callable(getattr(model,'predict_proba',None)) or not hasattr(model,'classes_'):
            raise TypeError('Expected a classifier with predict_proba and classes_')
        return model
    except Exception:
        raise ModelLoadError('The trained model artifact could not be loaded. Retrain the model and try again.') from None

def predict(data,model=None):
    row=validate_features(data); model=model or load_model(); probabilities=model.predict_proba(row)[0]; labels=model.classes_; order=sorted(range(len(probabilities)),key=lambda i:float(probabilities[i]),reverse=True)[:3]
    if len(probabilities)!=len(labels) or len(order)<3:
        raise ValueError('The loaded classifier must provide probabilities for at least three crop classes')
    if any(not 0<=float(probabilities[i])<=1 for i in order):
        raise ValueError('The classifier returned invalid probability scores')
    alternatives=[{'crop':str(labels[i]),'score':round(float(probabilities[i]),4)} for i in order]
    crop=alternatives[0]['crop'];return {'recommended_crop':crop,'confidence':alternatives[0]['score'],'alternatives':alternatives,'explanation':explain(data,crop)}
