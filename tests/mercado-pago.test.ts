import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { needsOnlinePayment } from '../src/features/payments/mercado-pago';
import { marketplaceFee, platformFeePercent } from '../supabase/functions/_shared/marketplace';
import { decryptToken, encryptToken, validSignature } from '../supabase/functions/_shared/mercado-pago';

const sign = (secret: string, manifest: string) => createHmac('sha256', secret).update(manifest).digest('hex');

test('webhook signature accepts only the real secret and data', async () => {
  const v1 = sign('secreto', 'id:123;request-id:abc;ts:1742505638683;');
  const header = `ts=1742505638683,v1=${v1}`;
  assert.equal(await validSignature('secreto', header, 'abc', '123'), true);
  assert.equal(await validSignature('otro', header, 'abc', '123'), false);
  assert.equal(await validSignature('secreto', header, 'abc', '124'), false);
  assert.equal(await validSignature('secreto', null, 'abc', '123'), false);
  assert.equal(await validSignature('secreto', 'ts=1,v1=zz', 'abc', '123'), false);
});

test('webhook signature leaves out values that are not sent', async () => {
  const header = `ts=5, v1=${sign('s', 'id:9;ts:5;')}`;
  assert.equal(await validSignature('s', header, null, '9'), true);
});

test('seller tokens are encrypted and tied to the client secret', async () => {
  const cfg = { clientId: '1', clientSecret: 'a', webhookSecret: 'b', siteUrl: '', functionsUrl: '' };
  const sealed = await encryptToken(cfg, 'APP_USR-ñ');
  assert.ok(!sealed.includes('APP_USR'));
  assert.equal(await decryptToken(cfg, sealed), 'APP_USR-ñ');
  await assert.rejects(decryptToken({ ...cfg, clientSecret: 'x' }, sealed));
});

test('a ticket needs online payment only while it is pending in an online tournament', () => {
  const pending = { payment_status: 'Pendiente', attendance_status: 'Pendiente' } as const;
  assert.equal(needsOnlinePayment(pending, { online_payment: true }), true);
  assert.equal(needsOnlinePayment(pending, { online_payment: false }), false);
  assert.equal(needsOnlinePayment({ ...pending, payment_status: 'Pagado' }, { online_payment: true }), false);
  assert.equal(needsOnlinePayment({ ...pending, attendance_status: 'Retirado' }, { online_payment: true }), false);
});

test('the platform keeps 5% of each ticket, rounded to cents', () => {
  assert.equal(platformFeePercent(), 5);
  assert.deepEqual(marketplaceFee(450), { marketplace_fee: 22.5 });
  assert.deepEqual(marketplaceFee(450.5), { marketplace_fee: 22.53 });
  assert.deepEqual(marketplaceFee(0.05), {});
});

test('with the fee off the organizer gets the whole charge', () => {
  assert.deepEqual(marketplaceFee(450, { enabled: false, feePercent: 5 }), {});
  assert.deepEqual(marketplaceFee(450, { enabled: true, feePercent: 0 }), {});
});
