import unittest,sys,tempfile,asyncio,csv,os
from pathlib import Path
from unittest.mock import patch
import joblib
import httpx
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from src.preprocess import validate_features
from src.predict import predict,load_model,ModelLoadError,MODEL_PATH
from src.app import app,create_app
from src.evaluate import evaluate,save_report

class ToyModel:
    classes_=['rice','maize','chickpea','cotton']
    def predict_proba(self,rows): return [[.1,.7,.15,.05]]
    def predict(self,rows): return ['maize' for _ in rows]

class PredictionTests(unittest.TestCase):
    def setUp(self): self.data={'N':80,'P':40,'K':40,'temperature':25,'humidity':70,'ph':6.5,'rainfall':100}
    def post_api(self,path,payload):
        async def request():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test') as client:
                return await client.post(path,json=payload)
        return asyncio.run(request())
    def get_api(self,path):
        async def request():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test') as client:
                return await client.get(path)
        return asyncio.run(request())
    def get_from_app(self,application,path):
        async def request():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=application),base_url='http://test') as client:
                return await client.get(path)
        return asyncio.run(request())
    def test_valid_features(self): self.assertEqual(list(validate_features(self.data).columns),['N','P','K','temperature','humidity','ph','rainfall'])
    def test_missing_feature_rejected(self):
        with self.assertRaises(ValueError): validate_features({k:v for k,v in self.data.items() if k!='N'})
    def test_out_of_range_rejected(self):
        with self.assertRaises(ValueError): validate_features({**self.data,'ph':15})
    def test_non_finite_and_boolean_inputs_rejected(self):
        with self.assertRaises(ValueError): validate_features({**self.data,'N':float('nan')})
        with self.assertRaises(ValueError): validate_features({**self.data,'N':True})
    def test_non_object_input_rejected(self):
        with self.assertRaises(ValueError): validate_features(None)
    def test_top_three_and_explanation(self):
        result=predict(self.data,ToyModel());self.assertEqual(result['recommended_crop'],'maize');self.assertEqual(len(result['alternatives']),3);self.assertIn('season',result['explanation']['not_used']);self.assertEqual(result['confidence'],result['alternatives'][0]['score']);self.assertEqual(result['explanation']['input_values'],{k:self.data[k] for k in self.data})
    def test_missing_model_is_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(FileNotFoundError): load_model(Path(directory)/'missing.joblib')
    def test_model_serialization_round_trip(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'toy.joblib';joblib.dump(ToyModel(),path)
            self.assertEqual(predict(self.data,load_model(path))['recommended_crop'],'maize')
    def test_unreadable_model_has_safe_error(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'bad.joblib';path.write_text('not a model',encoding='utf-8')
            with self.assertRaises(ModelLoadError): load_model(path)
    def test_api_rejects_invalid_values(self):
        response=self.post_api('/predict',{**self.data,'ph':15})
        self.assertEqual(response.status_code,422)
    def test_api_returns_expected_response_shape(self):
        expected=predict(self.data,ToyModel())
        with patch('src.app.predict',return_value=expected):
            response=self.post_api('/predict',self.data)
        self.assertEqual(response.status_code,200)
        self.assertEqual(set(response.json()),{'recommended_crop','confidence','alternatives','explanation'})
        self.assertEqual(len(response.json()['alternatives']),3)
    def test_api_reports_missing_model_as_service_unavailable(self):
        with patch('src.app.predict',side_effect=FileNotFoundError('local detail')):
            response=self.post_api('/predict',self.data)
        self.assertEqual(response.status_code,503)
        self.assertNotIn('local detail',response.text)
    def test_health_reports_missing_or_unusable_model_as_service_unavailable(self):
        with patch('src.app.load_model',side_effect=FileNotFoundError('private model path')):
            missing=self.get_api('/health')
        self.assertEqual(missing.status_code,503)
        self.assertNotIn('private model path',missing.text)
        with patch('src.app.load_model',return_value=object()):
            unusable=self.get_api('/health')
        self.assertEqual(unusable.status_code,503)
        self.assertNotIn('Traceback',unusable.text)
    def test_documentation_is_enabled_locally_and_disabled_in_production_by_default(self):
        with patch.dict(os.environ,{},clear=True):
            local=create_app()
        self.assertEqual(local.docs_url,'/docs')
        self.assertEqual(local.redoc_url,'/redoc')
        self.assertEqual(local.openapi_url,'/openapi.json')
        self.assertEqual(self.get_from_app(local,'/docs').status_code,200)
        with patch.dict(os.environ,{'ML_ENV':'production'},clear=True):
            production=create_app()
        self.assertIsNone(production.docs_url)
        self.assertIsNone(production.redoc_url)
        self.assertIsNone(production.openapi_url)
        self.assertEqual(self.get_from_app(production,'/docs').status_code,404)
        self.assertEqual(self.get_from_app(production,'/openapi.json').status_code,404)
    def test_production_documentation_requires_explicit_enable_flag(self):
        with patch.dict(os.environ,{'ML_ENV':'production','ML_DOCS_ENABLED':'true'},clear=True):
            enabled=create_app()
        self.assertEqual(enabled.docs_url,'/docs')
        self.assertEqual(self.get_from_app(enabled,'/docs').status_code,200)
        with patch.dict(os.environ,{'ML_ENV':'production','ML_DOCS_ENABLED':'unrecognized'},clear=True):
            disabled=create_app()
        self.assertIsNone(disabled.docs_url)
    def test_model_path_is_independent_of_current_working_directory(self):
        original=Path.cwd()
        with tempfile.TemporaryDirectory() as directory:
            try:
                os.chdir(directory)
                model=load_model()
                self.assertTrue(callable(model.predict_proba))
            finally:
                os.chdir(original)
    @unittest.skipUnless(MODEL_PATH.is_file(),'Train the benchmark model to run this integration check')
    def test_trained_model_health_and_prediction_api(self):
        dataset=Path(__file__).resolve().parents[1]/'dataset'/'Crop_recommendation.csv'
        with dataset.open(newline='',encoding='utf-8') as handle:
            row=next(csv.DictReader(handle))
        payload={key:float(row[key]) for key in ['N','P','K','temperature','humidity','ph','rainfall']}
        health=self.get_api('/health')
        self.assertEqual(health.status_code,200)
        self.assertTrue(health.json()['model_available'])
        response=self.post_api('/predict',payload)
        self.assertEqual(response.status_code,200)
        self.assertEqual(len(response.json()['alternatives']),3)
    def test_evaluation_report_metrics_and_json_artifact(self):
        metrics=evaluate(ToyModel(),[[0],[1]],['maize','rice'])
        self.assertTrue({'accuracy','weighted_precision','weighted_recall','weighted_f1','classification_report','confusion_matrix'}<=set(metrics))
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'evaluation.json';save_report({'test':metrics},path)
            self.assertEqual(path.exists(),True)
            self.assertIn('weighted_f1',path.read_text(encoding='utf-8'))

if __name__=='__main__': unittest.main()
