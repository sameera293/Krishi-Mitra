import argparse
import hashlib
import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.ensemble import RandomForestClassifier,HistGradientBoostingClassifier
from sklearn.tree import DecisionTreeClassifier
from sklearn.model_selection import StratifiedKFold,cross_val_score,train_test_split
from threadpoolctl import threadpool_limits
from .preprocess import FEATURES,RANGES
from .evaluate import evaluate,save_report
ROOT=Path(__file__).resolve().parents[1]
def train(dataset, output_dir=None, cv_splits=5):
    dataset=Path(dataset)
    if not dataset.is_file():
        raise FileNotFoundError(f'Dataset not found: {dataset}')
    df=pd.read_csv(dataset)
    required=FEATURES+['label']
    missing_columns=[c for c in required if c not in df.columns]
    if missing_columns:
        raise ValueError('Dataset missing required columns: '+', '.join(missing_columns))

    raw=df[required].copy()
    for column in FEATURES:
        raw[column]=pd.to_numeric(raw[column],errors='coerce')
    raw['label']=raw['label'].astype('string').str.strip()
    raw.loc[raw['label'].eq(''),'label']=pd.NA
    missing_values=raw.isna().sum().to_dict()
    duplicates=int(raw.duplicated().sum())
    clean=raw.drop_duplicates().dropna().copy()
    if len(clean)<20 or clean.label.nunique()<2:
        raise ValueError('Need at least 20 complete rows and two crop labels')
    for column,(low,high) in RANGES.items():
        values=clean[column].to_numpy(dtype=float)
        if not np.isfinite(values).all():
            raise ValueError(f'Dataset contains non-finite values in {column}')
        if ((values<low)|(values>high)).any():
            raise ValueError(f'Dataset values for {column} must be within {low}..{high}')

    X=clean[FEATURES]
    y=clean['label'].astype(str)
    X_train,X_test,y_train,y_test=train_test_split(
        X,y,test_size=.2,random_state=42,stratify=y)
    smallest_class=int(y_train.value_counts().min())
    n_splits=min(int(cv_splits),smallest_class)
    if n_splits<2:
        raise ValueError('Each crop class needs at least two training rows for stratified cross-validation')

    candidates={
        # Small benchmark data does not benefit from spawning every Windows worker.
        'random_forest':RandomForestClassifier(n_estimators=300,class_weight='balanced',random_state=42,n_jobs=1),
        'decision_tree':DecisionTreeClassifier(class_weight='balanced',random_state=42),
        'hist_gradient_boosting':HistGradientBoostingClassifier(random_state=42),
    }
    cv=StratifiedKFold(n_splits=n_splits,shuffle=True,random_state=42)
    cv_results={}
    results={}
    with threadpool_limits(limits=1):
        for name,model in candidates.items():
            print(f'Cross-validating {name} ({n_splits} stratified folds)...',flush=True)
            scores=cross_val_score(model,X_train,y_train,cv=cv,scoring='f1_weighted',n_jobs=1)
            cv_results[name]={'weighted_f1_mean':float(scores.mean()),'weighted_f1_std':float(scores.std(ddof=1)) if len(scores)>1 else 0.0,'fold_scores':[float(x) for x in scores]}
        # Model choice uses training-fold scores only; the held-out test partition is not consulted here.
        best_name=max(cv_results,key=lambda name:cv_results[name]['weighted_f1_mean'])
        for name,model in candidates.items():
            model.fit(X_train,y_train)
            results[name]=evaluate(model,X_test,y_test)
    best=candidates[best_name]

    output_dir=Path(output_dir) if output_dir else ROOT/'models'
    output_dir.mkdir(parents=True,exist_ok=True)
    model_path=output_dir/'crop_model.joblib'
    joblib.dump(best,model_path)

    overview,axes=plt.subplots(2,4,figsize=(14,7))
    axes=axes.ravel()
    for i,column in enumerate(FEATURES):
        clean[column].plot(kind='hist',bins=25,ax=axes[i],title=column)
    y.value_counts().sort_index().plot(kind='bar',ax=axes[7],title='Crop class counts')
    overview.tight_layout()
    overview.savefig(output_dir/'data_overview.png',dpi=150)
    plt.close(overview)

    selected=results[best_name]
    labels=selected['labels']
    cm=np.asarray(selected['confusion_matrix'])
    fig,ax=plt.subplots(figsize=(13,11))
    image=ax.imshow(cm,cmap='Greens',interpolation='nearest')
    fig.colorbar(image,ax=ax,label='Records')
    ax.set(xticks=np.arange(len(labels)),yticks=np.arange(len(labels)),xticklabels=labels,yticklabels=labels,
           xlabel='Predicted crop',ylabel='Actual dataset label',title=f'{best_name.replace("_"," ").title()} — held-out test set')
    plt.setp(ax.get_xticklabels(),rotation=60,ha='right',rotation_mode='anchor')
    fig.tight_layout()
    fig.savefig(output_dir/'confusion_matrix.png',dpi=160)
    plt.close(fig)

    digest=hashlib.sha256(dataset.read_bytes()).hexdigest()
    report={
        'dataset':str(dataset.resolve()),'dataset_sha256':digest,
        'rows_before_cleaning':int(len(raw)),'rows_after_cleaning':int(len(clean)),
        'missing_values_by_column':{k:int(v) for k,v in missing_values.items()},
        'duplicate_rows_removed':duplicates,
        'rows_dropped_for_missing_values':int(raw.drop_duplicates().shape[0]-len(clean)),
        'class_distribution':{str(k):int(v) for k,v in y.value_counts().items()},
        'feature_summary':clean[FEATURES].describe().to_dict(),
        'split':{'method':'stratified train-test split','train_fraction':0.8,'test_fraction':0.2,'random_state':42},
        'model_selection':{'method':'stratified cross-validation on training partition only','folds':n_splits,'random_state':42,'selection_metric':'weighted_f1','results':cv_results},
        'selected_model':best_name,'test_metrics_by_model':results,
        'artifacts':{'model':str(model_path),'evaluation':str(output_dir/'evaluation.json'),'confusion_matrix':str(output_dir/'confusion_matrix.png'),'data_overview':str(output_dir/'data_overview.png')},
        'deployment_note':'Held-out benchmark metrics are not regional agricultural validation. Dataset labels are benchmark classes, not measured yield or verified crop suitability. Validate with representative, independently collected regional and seasonal data before field use.'
    }
    save_report(report,output_dir/'evaluation.json')
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--dataset',default=str(ROOT/'dataset'/'crop_recommendation.csv'))
    p.add_argument('--output-dir',default=str(ROOT/'models'))
    a=p.parse_args()
    report=train(a.dataset,a.output_dir)
    print(f"Selected {report['selected_model']} using training-only cross-validation.")
    print(json.dumps({name:metrics['weighted_f1'] for name,metrics in report['test_metrics_by_model'].items()},indent=2))
    print(f"Evaluation report: {Path(a.output_dir)/'evaluation.json'}")
