import { API_URL } from '../apiUrl';

/**
 * Ask Android Auto for the screen back.
 *
 * The phone released video focus when its Exit button was pressed and
 * stopped sending frames, so simply showing autoapp's window again
 * gives a frozen one - that was tried on the car. The head unit has
 * to announce that it is taking focus, which only autoapp can do.
 *
 * So this is a request, not a command: the backend records it, the
 * launcher signals autoapp, autoapp announces the focus change to the
 * phone and the frames start again. Four hops, because the dash has
 * no way to speak to autoapp directly and inventing one for a button
 * would be a worse thing to own than a file.
 *
 * Deliberately fire-and-forget. There is nothing useful to do with a
 * failure here: the button stays where it is, the cluster carries on,
 * and the driver presses it again. Throwing out of a touch handler on
 * a moving car's dash buys nothing.
 */
export async function takeScreen() {
  try {
    await fetch(`${API_URL}/api/androidauto/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ want: 'projecting' }),
    });
  } catch {
    /* see above */
  }
}

export default takeScreen;
