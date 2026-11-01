import { isAbsolute } from 'node:path';

export const availableAddons = Object.freeze(['storytelling', 'alien', 'forecasting']);

// An add-on kept outside this package is named by the absolute path of its module, which exports
// register(server, service, { toolResult, z }). It is loaded only when named.
export const isAddonPath = (name) => isAbsolute(name) && /\.m?js$/u.test(name);

export function parseEnabledAddons(value = '') {
  if (typeof value !== 'string') {
    throw new Error('MEANING_MODEL_ADDONS must be a comma-separated string.');
  }
  const addons = [...new Set(value.split(',').map((name) => name.trim()).filter(Boolean))];
  for (const name of addons) {
    if (!availableAddons.includes(name) && !isAddonPath(name)) {
      throw new Error(
        `Unknown Meaning Model addon ${JSON.stringify(name)} in MEANING_MODEL_ADDONS. ` +
        `Available addons: ${availableAddons.join(', ')}, or the absolute path of an add-on module (.mjs or .js).`,
      );
    }
  }
  return addons;
}
