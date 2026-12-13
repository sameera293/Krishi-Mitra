import math
from collections.abc import Mapping
import pandas as pd

FEATURES=['N','P','K','temperature','humidity','ph','rainfall']
RANGES={'N':(0,300),'P':(0,300),'K':(0,300),'temperature':(-10,60),'humidity':(0,100),'ph':(0,14),'rainfall':(0,5000)}
def validate_features(data):
    if not isinstance(data,Mapping):
        raise ValueError('Prediction input must be an object of named feature values')
    errors=[]
    for field,(low,high) in RANGES.items():
        value=data.get(field)
        if value is None: errors.append(f'{field} is required')
        elif isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not low<=value<=high: errors.append(f'{field} must be a finite number between {low} and {high}')
    if errors: raise ValueError('; '.join(errors))
    # Keep named columns aligned with the estimator's training DataFrame to avoid
    # feature-order drift and sklearn feature-name warnings at inference time.
    return pd.DataFrame([{feature:float(data[feature]) for feature in FEATURES}],columns=FEATURES)
