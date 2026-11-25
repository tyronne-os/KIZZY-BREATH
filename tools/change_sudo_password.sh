#!/usr/bin/env bash
# Change the sudo/login password for user nola2027.
# RUN WITH: bash tools/change_sudo_password.sh
# It will prompt you for the NEW password twice (you type it yourself).

echo "=== Kizzy Builder — change sudo/login password ==="
echo "User: nola2027"
echo ""
echo "You will be asked for your CURRENT sudo password first (to authorize),"
echo "then the NEW password twice. Nothing is stored in this script."
echo ""
sudo passwd nola2027
echo ""
echo "=== Done. Verify with: sudo -k && sudo true ==="
