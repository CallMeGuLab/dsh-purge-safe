import('./lib/core.js').then(m => {
  const p = m.ALL_PATCHES;
  console.log('=== PATCHES INTEGRITY CHECK ===\n');
  
  // 1. 检查每个补丁的必要字段
  const errors = [];
  p.forEach((patch, idx) => {
    if (!patch.id || patch.id < 0) errors.push(`[${idx}] missing/invalid id`);
    if (!patch.name) errors.push(`[${idx}] missing name`);
    if (!patch.file && !patch.files) errors.push(`[${idx}] missing file/files`);
    if (patch.surfaces !== undefined && !Array.isArray(patch.surfaces)) errors.push(`[${idx}] surfaces must be an array`);
    if (patch.skipIfMarked && (!Array.isArray(patch.markers) || patch.markers.length === 0)) {
      errors.push(`[${idx}] skipIfMarked requires markers`);
    }
    // patterns + replace 是 replacements 的旧式等价写法；两种都算合法。
    const replacements = Array.isArray(patch.replacements)
      ? patch.replacements
      : (patch.patterns ?? []).map((pattern) => ({ pattern, replace: patch.replace }));
    if (replacements.length === 0) errors.push(`[${idx}] missing/invalid replacements`);
    const patterns = new Set();
    
    // 检查每个 replacement
    replacements.forEach((r, ridx) => {
      if (r.pattern === undefined || r.pattern === null || r.pattern === "") errors.push(`[id:${patch.id}] replacement[${ridx}] missing pattern`);
      if (typeof r.pattern !== "string" && !(r.pattern instanceof RegExp)) errors.push(`[id:${patch.id}] replacement[${ridx}] invalid pattern type`);
      if (r.replace === undefined) errors.push(`[id:${patch.id}] replacement[${ridx}] missing replace`);
      if (typeof r.replace !== "string") errors.push(`[id:${patch.id}] replacement[${ridx}] invalid replace type`);
      if (r.pattern instanceof RegExp) {
        const key = `re:${r.pattern.source}/${r.pattern.flags}`;
        if (patterns.has(key)) errors.push(`[id:${patch.id}] duplicate replacement pattern ${key}`);
        patterns.add(key);
      } else if (typeof r.pattern === "string") {
        const key = `str:${r.pattern}`;
        if (patterns.has(key)) errors.push(`[id:${patch.id}] duplicate replacement pattern`);
        patterns.add(key);
        if (r.pattern === r.replace) errors.push(`[id:${patch.id}] replacement[${ridx}] is a no-op`);
      }
    });
  });
  
  if (errors.length > 0) {
    console.log('❌ ERRORS:');
    errors.forEach(e => console.log('  ' + e));
    process.exit(1);
  } else {
    console.log('✅ All patches have required fields');
  }
  
  // 2. 检查 ID 重复
  const ids = p.map(x => x.id);
  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (duplicates.length > 0) {
    console.log('❌ Duplicate IDs:', [...new Set(duplicates)]);
    process.exit(1);
  } else {
    console.log('✅ No duplicate IDs');
  }
  
  // 3. 检查 markers 是否与 skipIfMarked 配对
  const noMarkers = p.filter(x => !x.markers || x.markers.length === 0);
  const withSkip = noMarkers.filter(x => x.skipIfMarked);
  if (withSkip.length > 0) {
    console.log('⚠️  skipIfMarked but no markers:', withSkip.map(x => x.id));
  } else {
    console.log('✅ All skipIfMarked patches have markers');
  }
  
  console.log('\n📊 Summary:');
  console.log('  Total patches:', p.length);
  console.log('  Required (optional:false):', p.filter(x => !x.optional).length);
  console.log('  Optional (optional:true):', p.filter(x => x.optional).length);
  
  console.log('\n✅ All checks passed. Plugin can proceed.');
}).catch(e => {
  console.error('❌ Error:', e.message);
  process.exit(1);
});
