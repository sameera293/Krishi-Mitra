import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import { cropLabel, roleLabel, translatedApiError } from '../i18n/format';
import { GUIDE_TRANSLATIONS } from '../i18n/guides';

const seedGuideKeys = { 'soil-test': 'Soil', 'water-care': 'Water', 'integrated-pest-management': 'Pest' };
const languageNames = { en: 'English', hi: 'हिन्दी', te: 'తెలుగు' };

function initialGuide(key, language, records) {
  const existing = records.find(row => row.translation_key === key && row.language === language);
  if (existing) return { ...existing };
  const slug = seedGuideKeys[key];
  const translated = slug ? GUIDE_TRANSLATIONS[language]?.[slug] : null;
  const english = slug ? GUIDE_TRANSLATIONS.en[slug] : null;
  return {
    id: '', translation_key: key || '', language,
    title: translated?.title || english?.title || '',
    content: translated?.content || english?.content || '',
    category: records.find(row => row.translation_key === key)?.category || '',
  };
}

function StatePill({ value, t }) {
  const key = value === 'online' ? 'online' : value === 'configured' ? 'configured' : value === 'unconfigured' ? 'unconfigured' : 'unavailable';
  return <span className={`admin-status ${key}`}>{t(key)}</span>;
}

export default function AdminDashboard({ user }) {
  const { t, i18n } = useTranslation();
  const [dashboard, setDashboard] = useState(null);
  const [users, setUsers] = useState([]);
  const [guides, setGuides] = useState([]);
  const [system, setSystem] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [selectedGuideKey, setSelectedGuideKey] = useState('');
  const [guideLanguage, setGuideLanguage] = useState('en');
  const [guideForm, setGuideForm] = useState({ translation_key: '', title: '', content: '', category: '' });
  const [guideBusy, setGuideBusy] = useState(false);
  const [crop, setCrop] = useState({ crop_name: '', scientific_name: '', season: '', water_requirements: '', growth_duration_days: '' });

  async function loadUsers(filters = {}) {
    const response = await api.get('/admin/users', { params: filters });
    setUsers(response.data.users);
    setDrafts(Object.fromEntries(response.data.users.map(row => [row.id, { role: row.role, is_active: row.is_active !== false }])));
  }

  async function load() {
    setBusy(true);
    setError('');
    try {
      const [analytics, accountRows, guideRows, status] = await Promise.all([
        api.get('/admin/dashboard'), api.get('/admin/users'), api.get('/admin/guides'), api.get('/admin/system-status'),
      ]);
      setDashboard(analytics.data);
      setUsers(accountRows.data.users);
      setDrafts(Object.fromEntries(accountRows.data.users.map(row => [row.id, { role: row.role, is_active: row.is_active !== false }])));
      setGuides(guideRows.data.guides);
      setSystem(status.data);
      setMessage('');
    } catch (cause) {
      setError(translatedApiError(cause, t, 'loadError'));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { load(); }, []);

  const expertUsers = useMemo(() => users.filter(row => row.role === 'expert'), [users]);
  const guideKeys = useMemo(() => [...new Set(guides.map(row => row.translation_key).filter(Boolean))], [guides]);

  function selectGuide(key, language = 'en') {
    setSelectedGuideKey(key);
    setGuideLanguage(language);
    setGuideForm(key ? initialGuide(key, language, guides) : { translation_key: '', title: '', content: '', category: '' });
  }

  function changeGuideLanguage(language) {
    setGuideLanguage(language);
    setGuideForm(form => ({ ...initialGuide(selectedGuideKey, language, guides), category: form.category || initialGuide(selectedGuideKey, language, guides).category }));
  }

  async function updateUser(row) {
    const draft = drafts[row.id] || { role: row.role, is_active: row.is_active !== false };
    try {
      const response = await api.patch(`/admin/users/${row.id}`, draft);
      setUsers(current => current.map(item => item.id === row.id ? response.data.user : item));
      setDrafts(current => ({ ...current, [row.id]: { role: response.data.user.role, is_active: response.data.user.is_active } }));
      await loadUsers({ q: search || undefined, role: roleFilter || undefined });
      const analytics = await api.get('/admin/dashboard');
      setDashboard(analytics.data);
      setMessage(t('accountSaved'));
    } catch (cause) {
      setMessage(cause?.response?.status === 409 ? t('lastAdminError') : translatedApiError(cause, t, 'saveError'));
    }
  }

  async function showDetails(id) {
    try {
      const response = await api.get(`/admin/users/${id}`);
      setSelectedUser(response.data);
    } catch (cause) {
      setMessage(translatedApiError(cause, t, 'loadError'));
    }
  }

  async function saveGuide(event) {
    event.preventDefault();
    setGuideBusy(true);
    setMessage('');
    try {
      const payload = { ...guideForm, language: guideLanguage };
      const response = guideForm.id
        ? await api.put(`/admin/guides/${guideForm.id}`, payload)
        : await api.post('/admin/guides', payload);
      const saved = response.data.guide;
      setGuides(current => [...current.filter(row => row.id !== saved.id), saved]);
      setGuideForm(saved);
      setSelectedGuideKey(saved.translation_key);
      setMessage(t('guideSaved'));
    } catch (cause) {
      setMessage(translatedApiError(cause, t, 'saveError'));
    } finally {
      setGuideBusy(false);
    }
  }

  async function addCrop(event) {
    event.preventDefault();
    try {
      await api.post('/admin/crops', { ...crop, growth_duration_days: crop.growth_duration_days ? Number(crop.growth_duration_days) : undefined });
      setCrop({ crop_name: '', scientific_name: '', season: '', water_requirements: '', growth_duration_days: '' });
      setMessage(t('cropSaved'));
    } catch (cause) {
      setMessage(translatedApiError(cause, t, 'saveError'));
    }
  }

  const totals = dashboard?.totals || Object.fromEntries(['farmer', 'expert', 'admin'].map(role => [role, dashboard?.users?.find(row => row.role === role)?.total || 0]));

  return <>
    <div className="page-heading"><span className="eyebrow">{t('platformManagement')}</span><h1>{t('adminDashboard')}</h1><p>{t('adminIntro')}</p></div>
    {message && <p className="muted" role="status">{message}</p>}
    {error ? <div className="card state"><p className="error">{error}</p><button className="secondary" onClick={load}>{t('retry')}</button></div> : busy ? <div className="card state" role="status">{t('loading')}</div> : <>
      {dashboard && <>
        <div className="grid four">
          {[[t('totalUsers'), totals.farmer + totals.expert + totals.admin], [t('farmers'), totals.farmer], [t('experts'), totals.expert], [t('administrators'), totals.admin], [t('totalRecommendations'), dashboard.recommendations]].map(([label, value]) => <div className="card stat" key={label}><small>{label}</small><b>{value}</b></div>)}
        </div>
        <div className="grid two admin-panels">
          <section className="card"><h2>{t('popularCrops')}</h2>{dashboard.popularCrops.length ? dashboard.popularCrops.map(row => <p className="list-row" key={row.recommended_crop}>{cropLabel(row.recommended_crop, t)}<b className="float">{row.total}</b></p>) : <p className="muted">{t('noActivity')}</p>}</section>
          <section className="card"><h2>{t('systemMonitoring')}</h2>{system && <div className="admin-status-grid">{[[t('serviceExpress'), system.status.express], [t('serviceDatabase'), system.status.database], [t('serviceMl'), system.status.ml], [t('serviceWeather'), system.status.weather], [t('serviceMarket'), system.status.market]].map(([label, status]) => <div className="admin-status-row" key={label}><span>{label}</span><StatePill value={status} t={t}/></div>)}</div>}<small className="muted">{t('providerStatusNote')} {system?.checkedAt && new Date(system.checkedAt).toLocaleTimeString(i18n.language)}</small></section>
        </div>
        <div className="grid two admin-panels">
          <section className="card"><h2>{t('recentUsers')}</h2>{dashboard.recentUsers?.length ? dashboard.recentUsers.map(row => <p className="list-row" key={row.id}><span>{row.name} · {roleLabel(row.role, t)}</span><small>{new Date(row.created_at).toLocaleDateString(i18n.language)}</small></p>) : <p className="muted">{t('noActivity')}</p>}</section>
          <section className="card"><h2>{t('recentRecommendations')}</h2>{dashboard.recentRecommendations?.length ? dashboard.recentRecommendations.map(row => <p className="list-row" key={row.id}><span>{cropLabel(row.recommended_crop, t)} · {row.farmer_name}</span><small>{new Date(row.created_at).toLocaleDateString(i18n.language)}</small></p>) : <p className="muted">{t('noActivity')}</p>}</section>
        </div>
      </>}

      <section className="card admin-section">
        <div className="section-title"><div><h2>{t('adminUsers')}</h2><p className="muted">{t('accountControlNote')}</p></div><b>{users.length}</b></div>
        <form className="admin-filters" onSubmit={event => { event.preventDefault(); loadUsers({ q: search || undefined, role: roleFilter || undefined }).catch(cause => setMessage(translatedApiError(cause, t, 'loadError'))); }}>
          <label>{t('searchUsers')}<input value={search} onChange={event => setSearch(event.target.value)} maxLength="100"/></label>
          <label>{t('filterRole')}<select value={roleFilter} onChange={event => setRoleFilter(event.target.value)}><option value="">{t('allRoles')}</option>{['farmer','expert','admin'].map(role => <option key={role} value={role}>{roleLabel(role, t)}</option>)}</select></label>
          <button className="secondary">{t('search')}</button>
        </form>
        <div className="table-wrap"><table><thead><tr><th>{t('name')}</th><th>{t('email')}</th><th>{t('role')}</th><th>{t('accountStatus')}</th><th>{t('joined')}</th><th>{t('actions')}</th></tr></thead><tbody>
          {users.map(row => { const draft = drafts[row.id] || { role: row.role, is_active: row.is_active !== false }; const self = row.id === user?.id; return <tr key={row.id}>
            <td>{row.name}</td><td>{row.email}</td><td><select aria-label={`${t('role')} ${row.name}`} value={draft.role} disabled={self} onChange={event => setDrafts(current => ({ ...current, [row.id]: { ...draft, role: event.target.value } }))}>{['farmer','expert','admin'].map(role => <option key={role} value={role}>{roleLabel(role, t)}</option>)}</select></td>
            <td><label className="inline-check"><input type="checkbox" checked={draft.is_active} disabled={self} onChange={event => setDrafts(current => ({ ...current, [row.id]: { ...draft, is_active: event.target.checked } }))}/>{draft.is_active ? t('activeStatus') : t('suspendedStatus')}</label></td>
            <td>{new Date(row.created_at).toLocaleDateString(i18n.language)}</td><td className="admin-actions"><button type="button" className="plain" onClick={() => showDetails(row.id)}>{t('viewDetails')}</button><button type="button" className="secondary" disabled={self || (draft.role === row.role && draft.is_active === (row.is_active !== false))} onClick={() => updateUser(row)}>{t('updateAccount')}</button></td>
          </tr>; })}
        </tbody></table>{!users.length && <p className="muted">{t('noUsers')}</p>}</div>
        {selectedUser && <div className="card user-details"><div className="section-title"><h3>{t('userDetails')}: {selectedUser.user.name}</h3><button type="button" className="plain" onClick={() => setSelectedUser(null)}>{t('close')}</button></div><p>{selectedUser.user.email} · {roleLabel(selectedUser.user.role, t)} · {selectedUser.user.is_active ? t('activeStatus') : t('suspendedStatus')}</p><p>{t('totalRecommendations')}: {selectedUser.recommendations}</p>{selectedUser.profile && <p>{[selectedUser.profile.village, selectedUser.profile.district, selectedUser.profile.state].filter(Boolean).join(', ') || '—'} · {selectedUser.profile.land_area || '—'} {t('unitAcres')}</p>}</div>}
      </section>

      <section className="card admin-section">
        <div className="section-title"><div><h2>{t('expertManagement')}</h2><p className="muted">{t('expertStatusNote')}</p></div><b>{expertUsers.length}</b></div>
        {expertUsers.length ? <div className="list">{expertUsers.map(row => <div className="list-row" key={row.id}><span>{row.name} · {row.email}</span><StatePill value={row.is_active === false ? 'unavailable' : 'online'} t={t}/></div>)}</div> : <p className="muted">{t('noExperts')}</p>}
      </section>

      <section className="card admin-section">
        <div className="section-title"><div><h2>{t('guideManagement')}</h2><p className="muted">{t('guidePreserveNote')}</p></div></div>
        <div className="guide-admin-grid">
          <div className="guide-admin-list"><button type="button" className="secondary" onClick={() => selectGuide('')}>{t('newGuide')}</button>{guideKeys.map(key => <div className="guide-admin-key" key={key}><b>{key}</b>{guides.filter(row => row.translation_key === key).map(row => <button type="button" className="plain" key={row.id} onClick={() => selectGuide(key, row.language)}>{languageNames[row.language] || row.language} · {row.title}</button>)}</div>)}</div>
          <form className="form-card" onSubmit={saveGuide}>
            <div className="form-grid">
              <label>{t('guideTranslationKey')}<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength="2" maxLength="80" value={guideForm.translation_key} onChange={event => setGuideForm({ ...guideForm, translation_key: event.target.value })}/></label>
              <label>{t('guideLanguage')}<select value={guideLanguage} onChange={event => changeGuideLanguage(event.target.value)}>{Object.entries(languageNames).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
              <label>{t('guideTitleField')}<input required minLength="2" maxLength="160" value={guideForm.title} onChange={event => setGuideForm({ ...guideForm, title: event.target.value })}/></label>
              <label>{t('guideCategoryField')}<input required minLength="2" maxLength="80" value={guideForm.category} onChange={event => setGuideForm({ ...guideForm, category: event.target.value })}/></label>
            </div>
            <label>{t('guideContentField')}<textarea required minLength="500" maxLength="30000" rows="15" value={guideForm.content} onChange={event => setGuideForm({ ...guideForm, content: event.target.value })}/></label>
            <button className="primary" disabled={guideBusy || !guideForm.translation_key}>{guideBusy ? t('loading') : t('saveGuide')}</button>
          </form>
        </div>
      </section>

      <form className="card form-card admin-section" onSubmit={addCrop}><h2>{t('addCrop')}</h2><div className="form-grid">{[['crop_name','crop'],['scientific_name','scientificName'],['season','season'],['water_requirements','waterRequirements'],['growth_duration_days','durationDays']].map(([key,label])=><label key={key}>{t(label)}<input required={key==='crop_name'} type={key==='growth_duration_days'?'number':'text'} min={key==='growth_duration_days'?1:undefined} value={crop[key]} onChange={event => setCrop({ ...crop, [key]: event.target.value })}/></label>)}</div><button className="primary">{t('saveCrop')}</button></form>
    </>}
  </>;
}
