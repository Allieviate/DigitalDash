/* The Reboot button's two warnings.
 *
 * Asked for a while back and, in the owner's words, "probably just
 * something that just got lost in the weeds". */

const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(
  path.join(__dirname, '..', 'GeneralSettingsTab.jsx'), 'utf8',
);

/* Strip block and line comments. Every phrase this file searches for
 * is also explained in prose beside the code, and an assertion that
 * matches its own documentation proves nothing - which has happened
 * eleven times in this project already. */
const CODE = SRC
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');

describe('the Reboot button warns twice before it commits', () => {
  it('the button opens the first warning rather than rebooting', () => {
    expect(CODE).toMatch(/onClick=\{\(\) => setRebootStage\('effect'\)\}/);
    /* The thing that must NOT be there: the button calling the
       handler directly. */
    expect(CODE).not.toMatch(/onClick=\{\(\) => handleReboot\(/);
  });

  it('only the LAST step sends confirmed', () => {
    /* If the first step sent it, there would be one warning wearing
       two coats. */
    const at = CODE.indexOf('if (last)');
    expect(at).toBeGreaterThan(-1);
    expect(CODE.slice(at, at + 160)).toMatch(/handleReboot\(true\)/);
    /* and exactly one place sends true */
    expect((CODE.match(/handleReboot\(true\)/g) || []).length).toBe(1);
  });

  it('the two warnings say different things', () => {
    /* THE POINT. Two identical "are you sure" prompts are theatre:
       the second tap becomes reflex and the gate stops being one.
       The first says what will HAPPEN; the second asks what the
       driver is ATTESTING TO. */
    const block = CODE.slice(CODE.indexOf('REBOOT_WARNINGS = {'));
    const effect = block.slice(block.indexOf('effect:'), block.indexOf('parked:'));
    const parked = block.slice(block.indexOf('parked:'), block.indexOf('};'));
    expect(effect).toContain('Restart the dash?');
    expect(parked).toContain('Is the car parked?');
    expect(effect).not.toEqual(parked);
    /* Different bodies, not just different titles. */
    const body = (s) => (s.match(/body:\s*'([^']*)'/) || [])[1];
    expect(body(effect)).not.toEqual(body(parked));
  });

  it('tells the driver another step is coming', () => {
    /* So the first warning is not mistaken for the commit. */
    expect(CODE).toContain('STEP 1 OF 2');
    expect(CODE).toContain('STEP 2 OF 2');
  });

  it('either step can be cancelled', () => {
    expect((CODE.match(/data-testid="reboot-cancel"/g) || []).length).toBe(1);
    expect(CODE).toMatch(/onClick=\{\(\) => setRebootStage\('idle'\)\}/);
  });

  it('there is only ONE path that sends confirmed', () => {
    /* There were two: this flow, and the older single-confirm block
       left underneath it. Two paths to the same irreversible act is
       two places for the gate to drift - and the old one was dead
       anyway, since the second warning already sends confirmed and
       the backend only asks when it has not been told. */
    expect((CODE.match(/handleReboot\(true\)/g) || []).length).toBe(1);
    expect(CODE).not.toMatch(/rebootConfirm/);
  });

  it('the button cannot be pressed again mid-warning', () => {
    expect(CODE).toMatch(/disabled=\{rebooting \|\| rebootStage !== 'idle'\}/);
  });

  it('the warnings are UI only - the backend still decides', () => {
    /* Two warnings are a courtesy. The parked gate is enforcement,
       and it lives in the backend where the page cannot assert its
       own safety. A known non-zero speed is refused whatever the
       driver taps through here. */
    expect(CODE).toMatch(/\$\{API_URL\}\/api\/system\/reboot/);
    /* Scoped to what the request SENDS. A first version forbade
       /speed/i anywhere in the file and matched resolveUnit(settings,
       'speed') in the units code - nothing to do with rebooting. */
    const body = CODE.slice(CODE.indexOf('/api/system/reboot'),
                            CODE.indexOf('/api/system/reboot') + 320);
    expect(body).toMatch(/JSON\.stringify\(\{ confirmed \}\)/);
    expect(body).not.toMatch(/speed/i);
    expect(body).not.toMatch(/parked/i);
  });
});
