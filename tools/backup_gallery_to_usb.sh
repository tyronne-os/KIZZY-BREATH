#!/usr/bin/env bash
# Kizzy Builder — back up the permanent gallery to the USB privately.
# Handles the encrypted "OPEN CODE VAULT" LUKS drive.
# RUN WITH: sudo bash tools/backup_gallery_to_usb.sh
set -e

GALLERY="/home/nola2027/Documents/kizzy/data/gallery"
MOUNT="/media/nola2027/KIZZY_USB"

echo "=== Kizzy Gallery → USB backup ==="
echo "Gallery: $GALLERY"
echo "Files to back up: $(find "$GALLERY" -type f ! -name index.json 2>/dev/null | wc -l)"
echo ""

# Install cryptsetup if missing
if ! command -v cryptsetup >/dev/null; then
  echo "Installing cryptsetup..."
  apt-get update -qq && apt-get install -y -qq cryptsetup
fi

# Identify the USB (the non-NVMe disk)
USB=$(lsblk -dn -o NAME,TRAN | awk '$2=="usb"{print "/dev/"$1; exit}')
echo "USB device: $USB"

if [ -z "$USB" ]; then
  echo "ERROR: no USB device found"; exit 1
fi

# Check if it is LUKS
if cryptsetup isLuks "$USB" 2>/dev/null; then
  echo "Encrypted LUKS volume detected."
  echo "---> Enter the USB passphrase when prompted to unlock it."
  cryptsetup luksOpen "$USB" kizzy_usb || { echo "Unlock failed"; exit 1; }
  DEV="/dev/mapper/kizzy_usb"
else
  echo "Unencrypted USB — using raw device."
  DEV="${USB}1"
  [ -b "$DEV" ] || DEV="$USB"
fi

# Format if no filesystem, then mount
if ! blkid "$DEV" >/dev/null 2>&1; then
  echo "No filesystem — formatting $DEV as ext4..."
  mkfs.ext4 -F "$DEV"
fi

mkdir -p "$MOUNT"
mount "$DEV" "$MOUNT" || { echo "Mount failed"; exit 1; }
echo "Mounted at $MOUNT"

# Copy gallery (private mirror — nothing deleted)
mkdir -p "$MOUNT/kizzy-gallery"
cp -av "$GALLERY"/. "$MOUNT/kizzy-gallery/"
echo "=== Backed up $(find "$MOUNT/kizzy-gallery" -type f | wc -l) files ==="

# Verify
echo "--- USB contents ---"
ls -lh "$MOUNT/kizzy-gallery" | head -20
echo "--- USB free space ---"
df -h "$MOUNT" | tail -1

echo "DONE — gallery privately mirrored to USB. Nothing wiped."
echo "To unmount later: sudo umount $MOUNT && sudo cryptsetup luksClose kizzy_usb"
