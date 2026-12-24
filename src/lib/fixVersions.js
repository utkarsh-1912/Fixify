// Field and value names per FIX version, custom dialect first.

import fix40 from '@/data/FIX/FIX40.json';
import fix41 from '@/data/FIX/FIX41.json';
import fix42 from '@/data/FIX/FIX42.json';
import fix43 from '@/data/FIX/FIX43.json';
import fix44 from '@/data/FIX/FIX44.json';
import fix50 from '@/data/FIX/FIX50.json';
import fixt11 from '@/data/FIX/FIXT11.json';
import { getCustomDialect } from './dialect';
import { FIX_TAGS, FIX_VALUES } from './fixTags';

export const FIX_DICTS = {
  'FIX.4.0': fix40,
  'FIX.4.1': fix41,
  'FIX.4.2': fix42,
  'FIX.4.3': fix43,
  'FIX.4.4': fix44,
  'FIX.5.0': fix50,
  'FIXT.1.1': fixt11,
};

const fieldsByVersion = Object.fromEntries(
  Object.entries(FIX_DICTS).map(([version, dict]) => [
    version,
    new Map((dict?.fields ?? []).map((f) => [String(f.tag), { name: f.name, values: new Map((f.values ?? []).map((v) => [String(v.enum), v.description])) }])),
  ])
);

const customField = (tag) => getCustomDialect()?.fields?.find?.((f) => String(f.tag) === String(tag));

export const tagNameIn = (tag, version) =>
  customField(tag)?.name ?? fieldsByVersion[version]?.get(String(tag))?.name ?? (FIX_TAGS[tag] || `CustomTag_${tag}`);

/** The meaning of an enumerated value, or the value itself when it has none. */
export function valueMeaningIn(tag, value, version) {
  if (value === undefined || value === null) return value;
  const custom = customField(tag)?.values?.find?.((v) => String(v.enum) === String(value));
  if (custom) return custom.description;
  return fieldsByVersion[version]?.get(String(tag))?.values.get(String(value)) ?? (FIX_VALUES[tag]?.[value] || value);
}
