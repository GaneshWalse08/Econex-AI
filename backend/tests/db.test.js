import { resolveDnsOverride } from '../src/config/db.js';

const SRV = 'mongodb+srv://u:p@cluster.example.mongodb.net/econex';

describe('resolveDnsOverride', () => {
  test('explicit DNS_SERVERS always wins', () => {
    expect(resolveDnsOverride({ uri: SRV, configured: '8.8.8.8, 1.1.1.1', current: ['192.168.1.1'] })).toEqual(['8.8.8.8', '1.1.1.1']);
  });
  test('falls back to public resolvers when Node only sees loopback for an SRV URI', () => {
    expect(resolveDnsOverride({ uri: SRV, current: ['127.0.0.1'] })).toEqual(['8.8.8.8', '1.1.1.1']);
  });
  test('leaves a healthy resolver alone', () => {
    expect(resolveDnsOverride({ uri: SRV, current: ['192.168.1.1'] })).toBeNull();
  });
  test('never touches DNS for a plain local mongodb:// URI', () => {
    expect(resolveDnsOverride({ uri: 'mongodb://127.0.0.1:27017/econex', current: ['127.0.0.1'] })).toBeNull();
  });
});
