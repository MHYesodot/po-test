#!/usr/bin/env bash
# Git asks for username/password via prompts; return fixed values.
case "$1" in
  *Username*) echo "codeza" ;;
  *Password*) echo "$GH_E2E_PAT_TOKEN" ;;
  *) echo "" ;;
esac
