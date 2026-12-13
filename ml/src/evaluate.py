import json
from pathlib import Path
from sklearn.metrics import accuracy_score,precision_recall_fscore_support,confusion_matrix,classification_report
def evaluate(model,X_test,y_test):
    pred=model.predict(X_test);p,r,f,_=precision_recall_fscore_support(y_test,pred,average='weighted',zero_division=0)
    return {'accuracy':float(accuracy_score(y_test,pred)),'weighted_precision':float(p),'weighted_recall':float(r),'weighted_f1':float(f),'labels':[str(x) for x in model.classes_],'confusion_matrix':confusion_matrix(y_test,pred,labels=model.classes_).tolist(),'classification_report':classification_report(y_test,pred,zero_division=0,output_dict=True)}
def save_report(report,path):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    def convert(value):
        if hasattr(value,'item'):return value.item()
        if isinstance(value,Path):return str(value)
        raise TypeError(f'Value of type {type(value).__name__} is not JSON serializable')
    temporary=path.with_suffix(path.suffix+'.tmp')
    with temporary.open('w',encoding='utf-8') as f:json.dump(report,f,indent=2,allow_nan=False,default=convert)
    temporary.replace(path)
