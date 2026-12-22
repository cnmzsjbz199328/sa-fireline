import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSETS } from '../src/assets.mjs';
import { TERRAIN_PACK, CELL_COUNT, GW, GH } from '../src/terrain.mjs';
import { STAGES, TOWN_DEFS, WEATHER_PRESETS } from '../src/config.mjs';
import { requestForecast } from '../src/weather.mjs';

test('terrain and campaign data are internally consistent', () => {
  assert.equal(GW * GH, CELL_COUNT);
  assert.equal(TERRAIN_PACK.t.length, CELL_COUNT);
  assert.equal(TERRAIN_PACK.e.length, CELL_COUNT);
  assert.equal(STAGES.length, 5);
  assert.equal(TOWN_DEFS.length, 6);
  for (const stage of STAGES) {
    assert.ok(WEATHER_PRESETS[stage.windPresetIdx]);
    for (const point of [...stage.ignitions, ...stage.startUnits]) {
      assert.ok(point.nx >= 0 && point.nx <= 1 && point.ny >= 0 && point.ny <= 1);
    }
  }
});

test('all six embedded assets decode with the expected image signature', () => {
  assert.equal(Object.keys(ASSETS).length, 6);
  for (const uri of Object.values(ASSETS)) {
    const [header, data] = uri.split(',');
    const bytes = Buffer.from(data, 'base64');
    assert.ok(bytes.length > 1000);
    assert.ok(header.includes('jpeg') ? bytes[0] === 255 && bytes[1] === 216 : bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
  }
});

test('weather handles single/multiple forecasts and propagates HTTP failures', async t => {
  const sample = {current: {temperature_2m: 30}};
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async url => {
    assert.equal(new URL(url).searchParams.get('models'),'best_match');
    return {ok:true,json:async()=>sample};
  };
  assert.deepEqual(await requestForecast(), [sample]);
  globalThis.fetch = async () => ({ok:true,json:async()=>[sample,sample]});
  assert.deepEqual(await requestForecast(), [sample,sample]);
  globalThis.fetch = async () => ({ok:false,status:503});
  await assert.rejects(requestForecast(), /HTTP 503/);
});
