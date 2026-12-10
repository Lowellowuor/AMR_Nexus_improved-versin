import assert from 'node:assert/strict';
import test from 'node:test';
import { API_ENDPOINTS } from '../../src/api/endpoints.ts';
import { evaluateClientAstPanel, previewClsiRules } from '../../src/lib/clsiRules.ts';

test('previewClsiRules flags intrinsic resistance when K. pneumoniae is marked Susceptible to Ampicillin', () => {
  const res = previewClsiRules({
    pathogen: 'Klebsiella pneumoniae',
    antibiotic_tested: 'Ampicillin',
    antibiotic_class: 'Penicillin',
    sir_result: 'S',
    specimen_type: 'Blood',
    sector: 'Human',
  });

  assert.equal(res.requires_lab_verification, true);
  assert.ok(res.flags.some((f) => f.code === 'INTRINSIC_RESISTANCE_CONFLICT'));
});

test('previewClsiRules flags specimen-agent mismatch for Nitrofurantoin on Blood specimens', () => {
  const res = previewClsiRules({
    pathogen: 'Escherichia coli',
    antibiotic_tested: 'Nitrofurantoin',
    antibiotic_class: 'Nitrofuran',
    sir_result: 'S',
    specimen_type: 'Blood',
    sector: 'Human',
  });

  assert.ok(res.flags.some((f) => f.code === 'SPECIMEN_AGENT_MISMATCH'));
});

test('evaluateClientAstPanel classifies MDR when 3+ distinct antibiotic classes are non-susceptible', () => {
  const result = evaluateClientAstPanel({
    pathogen: 'Klebsiella pneumoniae',
    specimen_type: 'Urine',
    panel: [
      { antibiotic_tested: 'Ceftriaxone', antibiotic_class: '3rd Gen Cephalosporin', sir_result: 'R' },
      { antibiotic_tested: 'Ciprofloxacin', antibiotic_class: 'Fluoroquinolone', sir_result: 'R' },
      { antibiotic_tested: 'Gentamicin', antibiotic_class: 'Aminoglycoside', sir_result: 'R' },
      { antibiotic_tested: 'Meropenem', antibiotic_class: 'Carbapenem', sir_result: 'S' },
    ],
  });

  assert.equal(result.testedClasses, 4);
  assert.equal(result.nonSusceptibleClasses, 3);
  assert.equal(result.predictedProfile, 'MDR');
});

test('API_ENDPOINTS keeps clean relative REST paths decoupled from host URLs', () => {
  assert.equal(API_ENDPOINTS.system.health, '/health');
  assert.equal(API_ENDPOINTS.predictions.create, '/predict');
  assert.equal(API_ENDPOINTS.ml.discrepancies, '/ml/discrepancies');
  assert.equal(API_ENDPOINTS.interop.whonet, '/interop/whonet');
});
