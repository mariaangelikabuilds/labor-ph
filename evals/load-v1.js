const fs = require('node:fs');
const path = require('node:path');

module.exports = function loadTests() {
  const file = path.join(__dirname, 'v1.jsonl');
  const raw = fs.readFileSync(file, 'utf8').trim();
  if (!raw) return [];
  return raw.split('\n').map((line) => {
    const t = JSON.parse(line);
    return {
      description: `${t.id} · ${t.subset}`,
      vars: {
        query: t.query,
        subset: t.subset,
      },
      metadata: {
        id: t.id,
        subset: t.subset,
        should_refuse: !!t.should_refuse,
        must_contain: t.must_contain ?? [],
        must_not_contain: t.must_not_contain ?? [],
        expected_citations: t.expected_citations ?? [],
        tags: t.tags ?? [],
      },
    };
  });
};
