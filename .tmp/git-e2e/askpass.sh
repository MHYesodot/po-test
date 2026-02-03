#!/usr/bin/env bash
case "$1" in
  *Username*) echo "codeza" ;;
  *Password*) echo "$GH_E2E_PAT_TOKEN" ;;
  *) echo "" ;;
esac
