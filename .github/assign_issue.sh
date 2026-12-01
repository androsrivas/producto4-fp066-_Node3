#!/usr/bin/env bash
set -euo pipefail
REPO="androsrivas/producto4-fp066-_Node3"

A="FedericoTito21"   # rol:mongoose
B="androsrivas"      # rol:tiempo-real
C="GerardGarroo"     # rol:roles-seguridad

# ---------- 0. Comprovar que tots són col·laboradors ----------
colabs=$(gh api repos/$REPO/collaborators --jq '.[].login')
falten=()
for u in "$A" "$B" "$C"; do
  grep -qx "$u" <<<"$colabs" || falten+=("$u")
done
if (( ${#falten[@]} )); then
  echo "⛔ Encara no han acceptat la invitació: ${falten[*]}"
  exit 1
fi

# ---------- 1. Assignar per rol ----------
assignar_rol() { # etiqueta usuari
  for n in $(gh issue list -R $REPO -l "$1" --state open --limit 100 --json number --jq '.[].number'); do
    gh issue edit "$n" -R $REPO --add-assignee "$2" >/dev/null
    echo "#$n -> $2"
  done
}
assignar_rol "rol:mongoose"        "$A"
assignar_rol "rol:tiempo-real"     "$B"
assignar_rol "rol:roles-seguridad" "$C"

# ---------- 2. Issues de tots (sense etiqueta rol:*): #3, #25, #29, #30 ----------
for n in $(gh issue list -R $REPO --state open --limit 100 --json number,labels \
           --jq '.[] | select([.labels[].name | startswith("rol:")] | any | not) | .number'); do
  gh issue edit "$n" -R $REPO --add-assignee "$A,$B,$C" >/dev/null
  echo "#$n -> tots"
done

# ---------- 3. Resum ----------
echo
for u in "$A" "$B" "$C"; do
  echo "$u: $(gh issue list -R $REPO -a "$u" --state open --limit 100 --json number --jq length) issues"
done