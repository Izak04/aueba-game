#!/bin/sh
# Gancho do certbot: recarrega o nginx quando o certificado é renovado.
systemctl reload nginx
