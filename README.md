# FRANK DigitalDash

## From a blank card

The whole machine rebuilds from this repo. Nothing on the Pi is the
source of truth, which is what makes a dead SD card an inconvenience
rather than a disaster.

### 1. Image the card

**Raspberry Pi OS Lite (64-bit)** — Lite, not the desktop image.

`setup_pi.sh` installs the display stack it needs (`xserver-xorg`,
`xinit`, `openbox`, `chromium`, `unclutter`) and `frank-display.service`
runs `xinit openbox-session` on vt1. The desktop image brings a session
manager and a pile of services that then have to be fought back off.

In Raspberry Pi Imager, open the settings gear **before writing** and
set the hostname, username, wifi, and **enable SSH**. Then the Pi comes
up reachable and never needs a keyboard or monitor of its own.

### 2. Install git

Lite does not ship git. The desktop image does, which is why this step
is easy to forget — and without it you cannot clone the repository that
contains the instructions for everything else.

```bash
sudo apt update
sudo apt install -y git
```

### 3. Clone and install

```bash
git clone https://github.com/Allieviate/DigitalDash.git ~/projects/DigitalDash
cd ~/projects/DigitalDash
git checkout Version-3
./scripts/setup_pi.sh
```

`setup_pi.sh` installs system packages, builds the Python virtualenv
and the frontend, and renders the systemd units from the templates in
`scripts/`. It takes a while on first run; the frontend build is most
of it.

### 4. CAN overlays, by hand

`setup_pi.sh` deliberately will not edit `/boot/firmware/config.txt`.
Getting that file wrong is how a Pi stops booting, and a script should
not be the thing that does it to you.

```bash
cat scripts/can_config.txt      # then add these lines to /boot/firmware/config.txt
sudo reboot
```

After the reboot, `ip link show can0` should list the interface.

### 5. Check it

```bash
./scripts/verify_pi.sh
```

### Choosing a cluster layout

The kiosk URL is overridable, so a layout can be selected without
editing a tracked file:

```
Environment=FRANK_APP_URL=http://localhost:3000/?cluster=hybrid
```

Add that with `sudo systemctl edit frank-kiosk` — **without** `--full`,
which opens a drop-in that cannot damage the unit, survives a
reinstall, and is undone by deleting
`/etc/systemd/system/frank-kiosk.service.d`.

---

## Ground-up rebuild

If your Pi services run but the kiosk shows a black screen, do a full clean rebuild:

```bash
cd ~/projects/DigitalDash
bash scripts/rebuild_ground_up.sh dash
```

- Use `dash` if your services are `dash-backend`, `dash-frontend`, `dash-kiosk`.
- Use `frank` if your services are `frank-backend`, `frank-frontend`, `frank-kiosk`.

This script will:
- stop services,
- recreate backend virtualenv + `.env`,
- rebuild frontend from clean dependencies + `.env`,
- restart services and print quick health checks.

---

## Storage

A Pi in a car writes constantly, and SD cards are the standard failure
point. One has already died in this build: scattered I/O errors and
`mmc0: Card stuck being busy!`, which ext4 correctly answered by
remounting the root filesystem read-only.

An NVMe HAT or a USB **SSD** is the real fix. A USB thumb drive is not
— same flash, cheaper controller.

Whatever it boots from, keep swap small or off the boot device. Swap is
the heaviest sustained write the machine does.
