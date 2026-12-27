import storeJson from '../../data/store.json';

export type StoreConfig = typeof storeJson;

export const storeConfig = storeJson as StoreConfig;

export const exeqraViews = storeConfig.exeqra.views;

export const SITE_URL = storeConfig.siteUrl.replace(/\/?$/, '/');