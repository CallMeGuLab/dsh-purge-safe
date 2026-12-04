import('./lib/core.js').then(m => {
  const p = m.ALL_PATCHES;
  const replacementsOf = m.patchReplacements;
  console.log('=== PATCHES INTEGRITY CHECK ===\n');

  if (typeof replacementsOf !== 'function') {
    console.error('❌ lib/core.js 未导出 patchReplacements：无法归一化新旧两套补丁模式');
    process.exit(1);
  }

  // 1. 检查每个补丁的必要字段
  const errors = [];
  p.forEach((patch, idx) => {
    if (!patch.id || patch.id < 0) errors.push(`[${idx}] missing/invalid id`);
    if (!patch.name) errors.push(`[${idx}] missing name`);
    if (!patch.file && !patch.files) errors.push(`[${idx}] missing file/files`);
    // 旧式 patterns+replace 由 core 归一化，这里同样归一化后再判，避免 7 条假失败。
    const pairList = replacementsOf(patch);
    if (!Array.isArray(pairList) || pairList.length === 0) {
      errors.push(`[${idx}] id:${patch.id} 既没有 replacements，也没有 patterns+replace`);
    }

    // 检查每个 replacement
    pairList?.forEach((r, ridx) => {
      if (!r.pattern) errors.push(`[id:${patch.id}] replacement[${ridx}] missing pattern`);
      if (r.replace === undefined) errors.push(`[id:${patch.id}] replacement[${ridx}] missing replace`);
    });

    // 旧式条目单数 marker 与新式 markers 都要被认到
    const hasMarker = Boolean(patch.marker) || (Array.isArray(patch.markers) && patch.markers.length > 0);
    if (!hasMarker && !patch.softSettle && !patch.hostCleanGate) {
      errors.push(`[id:${patch.id}] 没有 marker / markers，也没有 softSettle / hostCleanGate`);
    }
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
  const noMarkers = p.filter(x => !x.marker && (!x.markers || x.markers.length === 0));
  const withSkip = noMarkers.filter(x => x.skipIfMarked);
  if (withSkip.length > 0) {
    console.log('❌ skipIfMarked but no markers:', withSkip.map(x => x.id));
    process.exit(1);
  } else {
    console.log('✅ All skipIfMarked patches have markers');
  }

  // 4. 检查关键补丁 55/100/101/102
  const critical = [55, 100, 101, 102];
  critical.forEach(id => {
    const patch = p.find(x => x.id === id);
    if (!patch) {
      console.log(`❌ Critical patch ${id} not found`);
      process.exit(1);
    }
    console.log(`✅ Patch ${id}: ${patch.name} (${patch.file || patch.files})`);
  });

  console.log('\n📊 Summary:');
  console.log('  Total patches:', p.length);
  console.log('  Required (optional:false):', p.filter(x => !x.optional).length);
  console.log('  Optional (optional:true):', p.filter(x => x.optional).length);
  console.log('  旧式 patterns+replace 条目:', p.filter(x => !Array.isArray(x.replacements)).length);
  console.log('  总替换点 / replacement points:', p.reduce((n, x) => n + replacementsOf(x).length, 0));

  console.log('\n✅ All checks passed. Plugin can proceed.');
}).catch(e => {
  console.error('❌ Error:', e.message);
  process.exit(1);
});
