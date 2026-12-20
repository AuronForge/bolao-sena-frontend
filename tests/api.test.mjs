import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveParticipation } from '../src/api.js';
import { validateApiBaseUrl } from '../scripts/build.mjs';

const input = { name:'Teste de Integração', phone:'11999990000', games:[[1,2,3,4,5,6]], submissionKey:'b1948234-9817-4c55-8a31-ff878f09ccab' };
const receipt = { id:'BS26-94E85BB3-08B5-4635-BF91-279A7BA89ABD', name:input.name, phone:'+5511999990000', games:input.games, createdAt:'2026-12-20T15:00:00.000Z', status:'pending_payment', totalCents:600, saved:true };
test('frontend envia nome, contato, jogos e chave ao endereço configurado da API', async () => {
  let sent;
  const result = await saveParticipation('https://api.example', input, async (url, options) => { sent={url,options};return Response.json({ receipt },{status:201}); });
  assert.equal(sent.url,'https://api.example/api/participations');
  assert.equal(sent.options.method,'POST'); assert.deepEqual(JSON.parse(sent.options.body),input);
  assert.equal(sent.options.headers['Content-Type'],'application/json'); assert.deepEqual(result,receipt);
});
test('reenvio aceita a resposta 200 do mesmo comprovante', async () => {
  assert.deepEqual(await saveParticipation('https://api.example',input,async()=>Response.json({receipt})),receipt);
});
test('erros da API e falhas de rede não são tratados como gravação concluída', async () => {
  await assert.rejects(saveParticipation('https://api.example',input,async()=>Response.json({error:'Prazo encerrado.'},{status:410})),/Prazo encerrado/);
  await assert.rejects(saveParticipation('https://api.example',input,async()=>{throw new TypeError('Network failed');}),/dados foram mantidos/);
  await assert.rejects(saveParticipation('https://api.example',input,async()=>new Response('<html>Falha</html>')),/confirmação válida/);
});
test('PDF só pode prosseguir com confirmação correspondente aos dados enviados', async () => {
  for (const invalid of [{...receipt,saved:false},{...receipt,phone:'+5511999990001'},{...receipt,totalCents:1200},{...receipt,games:[[7,8,9,10,11,12]]}]) {
    await assert.rejects(saveParticipation('https://api.example',input,async()=>Response.json({receipt:invalid})),/não foi confirmada/);
  }
});
test('build exige uma origem de API válida e HTTPS no Vercel', () => {
  assert.equal(validateApiBaseUrl('https://api.example/ ',true),'https://api.example');
  assert.equal(validateApiBaseUrl('http://127.0.0.1:8787',false),'http://127.0.0.1:8787');
  for (const value of ['', 'https://user:password@api.example', 'https://api.example/api', 'https://api.example?token=test', 'javascript:alert(1)', 'http://api.example', 'http://127.0.0.1:8787']) {
    assert.throws(()=>validateApiBaseUrl(value,true));
  }
});
