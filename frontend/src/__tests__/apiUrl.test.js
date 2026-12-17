import { resolveApiUrl } from '../apiUrl';

const ORIGINAL = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe('resolveApiUrl', () => {
  test('an explicit backend URL wins', () => {
    process.env.REACT_APP_BACKEND_URL = 'http://10.0.0.5:9000';
    expect(resolveApiUrl()).toBe('http://10.0.0.5:9000');
  });

  test('a trailing slash is stripped, so callers can concatenate', () => {
    process.env.REACT_APP_BACKEND_URL = 'http://10.0.0.5:9000/';
    expect(resolveApiUrl()).toBe('http://10.0.0.5:9000');
  });

  test('with no explicit URL it points at this host on the API port', () => {
    delete process.env.REACT_APP_BACKEND_URL;
    // jsdom serves http://localhost/
    expect(resolveApiUrl()).toBe('http://localhost:8001');
  });

  test('the API port can be moved', () => {
    delete process.env.REACT_APP_BACKEND_URL;
    process.env.REACT_APP_BACKEND_PORT = '9999';
    expect(resolveApiUrl()).toBe('http://localhost:9999');
  });

  test('it never resolves to an empty string in a browser', () => {
    // The regression this module exists to prevent.
    //
    // Five components had written their own:
    //
    //     const API_URL = process.env.REACT_APP_BACKEND_URL || '';
    //
    // setup_pi.sh deliberately retires that variable so one build
    // serves both the Pi and the workbench, which collapsed those to
    // '' - sending every request out relative, to port 3000 where the
    // frontend is served and the API is not. On the Pi that was a 404
    // for every DHU, Android Auto and saved-device call.
    //
    // An empty base is only correct where there is no window at all.
    delete process.env.REACT_APP_BACKEND_URL;
    delete process.env.REACT_APP_BACKEND_PORT;
    const url = resolveApiUrl();
    expect(url).not.toBe('');
    expect(url).toMatch(/^https?:\/\/.+:\d+$/);
  });
});
