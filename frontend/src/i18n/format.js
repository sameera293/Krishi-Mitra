import { GUIDE_TRANSLATIONS } from './guides';

const guideSlugs = {
  'Start with a soil test': 'Soil',
  'Use water carefully': 'Water',
  'Integrated pest management': 'Pest',
};

const fieldKeys = {
  N: 'nitrogen', P: 'phosphorus', K: 'potassium', ph: 'ph', temperature: 'temperature',
  humidity: 'humidity', rainfall: 'rainfall', state: 'state', district: 'district',
  village: 'village', land_area: 'area', soil_type: 'soilType', irrigation_type: 'irrigation',
  season: 'season', previous_crop: 'previousCrop', name: 'name', email: 'email', password: 'password',
  comments: 'expertSuggestion', crop_name: 'cropName', scientific_name: 'scientificName',
  water_requirements: 'waterRequirements', growth_duration_days: 'durationDays',
};

export function fieldLabel(field, t) {
  const key = fieldKeys[field] || field;
  return t(key, { defaultValue: field.replaceAll('_', ' ') });
}

export function setLocalizedValidity(event, t) {
  const field = fieldLabel(event.target.name, t);
  const key = event.target.validity.valueMissing ? 'fieldRequired'
    : event.target.validity.typeMismatch ? 'invalidFieldValue' : 'invalidFieldValue';
  event.target.setCustomValidity(t(key, { field }));
}

export function clearValidity(event) {
  event.target.setCustomValidity('');
}

export function localizedDate(value, language, options) {
  const locale = ({ en: 'en-IN', hi: 'hi-IN', te: 'te-IN' })[language] || 'en-IN';
  return new Date(value).toLocaleString(locale, options);
}

export function roleLabel(role, t) {
  const key = ({ farmer: 'farmerRole', expert: 'expertRole', admin: 'adminRole' })[role];
  return key ? t(key) : role || '';
}

export function unitLabel(unit, t) {
  if (unit === 'INR/quintal') return t('currencyPerQuintal');
  return unit || '';
}

export function inputLabel(key, t) {
  const labels = { ...fieldKeys, preferred_language: 'language' };
  return t(labels[key] || key, { defaultValue: key.replaceAll('_', ' ') });
}

export function cropLabel(crop, t) {
  if (!crop) return '';
  const slug = String(crop).toLowerCase().replace(/[^a-z0-9]/g, '');
  const key = `crop${slug.charAt(0).toUpperCase()}${slug.slice(1)}`;
  return t(key, { defaultValue: crop });
}

export function optionLabel(value, group, t) {
  if (!value) return '';
  const slug = String(value).toLowerCase().replace(/[^a-z0-9]/g, '');
  const key = group === 'soil' ? `soil${slug.charAt(0).toUpperCase()}${slug.slice(1)}`
    : group === 'irrigation' ? `irrigation${slug.charAt(0).toUpperCase()}${slug.slice(1)}`
      : group === 'season' ? `season${slug.charAt(0).toUpperCase()}${slug.slice(1)}`
        : `category_${slug}`;
  return t(key, { defaultValue: value });
}

export function localizedGuide(guide, t, language) {
  const slug = guideSlugs[guide.title];
  const translation = slug ? GUIDE_TRANSLATIONS[language]?.[slug] : null;
  const nativeContentIsStructured = typeof guide.content === 'string'
    && guide.content.trim().length >= 500 && guide.content.includes('## ');
  if (!slug || (guide.language === language && (nativeContentIsStructured || !translation))) {
    return { ...guide, displayTitle: guide.title, displayContent: guide.content, sourceEnglish: guide.language === 'en' && language !== 'en' && !slug };
  }
  if (!translation) return { ...guide, displayTitle: guide.title, displayContent: guide.content, sourceEnglish: guide.language === 'en' };
  return {
    ...guide,
    displayTitle: translation.title,
    displayContent: translation.content,
    sourceEnglish: false,
  };
}

export function translatedApiError(error, t, fallback = 'serviceUnavailable') {
  const status = error?.response?.status;
  const path = error?.config?.url || '';
  if (!error?.response) return t('connectionError');
  if (status === 400) return t('validationError');
  if (status === 401) return path.includes('/auth/login') ? t('invalidCredentials') : t('sessionExpired');
  if (status === 403) return t('accessDenied');
  if (status === 404) return t('notFound');
  if (status === 409) return t('duplicateAccount');
  if (status === 504) return path.includes('/recommendations/') ? t('predictionTimedOut') : t('weatherTimedOut');
  if (status === 503) return path.includes('/recommendations/') ? t('recommendationUnavailable') : t('serviceUnavailable');
  return t(fallback);
}

export function translateProviderReason(reason, t, provider = 'weather') {
  const text = String(reason || '').toLowerCase();
  if (text.includes('not configured') || text.includes('credentials') || text.includes('resource id')) {
    return t(provider === 'weather' ? 'weatherNotConfigured' : 'marketNotConfigured');
  }
  if (text.includes('api key') || text.includes('401') || text.includes('403')) return t(provider === 'weather' ? 'weatherInvalidKey' : 'marketInvalidKey');
  if (text.includes('rate limit') || text.includes('429')) return t('weatherRateLimited');
  if (text.includes('timed out') || text.includes('timeout')) return t('weatherTimedOut');
  return t(provider === 'weather' ? 'weatherUnavailable' : 'marketUnavailable');
}

export function freshnessLabel(status, updatedAt, t, language = 'en') {
  const key = ({ live: 'providerLive', cached: 'providerCached', stale: 'providerStale', unavailable: 'providerUnavailable', 'offline-cached': 'offlineCached' })[status];
  const label = key ? t(key) : t('providerUnavailable');
  return updatedAt ? `${label} · ${t('updatedAt', { date: localizedDate(updatedAt, language) })}` : label;
}
