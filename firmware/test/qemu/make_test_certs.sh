#!/usr/bin/env bash
# FW-1307 uçtan uca testinin TLS sertifikaları (yalnızca test; 30 gün):
#   <dizin>/ca.pem                     firmware'e gömülen test CA'sı (idf.py -D YT_TLS_CA_FILE=<dizin>/ca.pem)
#   <dizin>/good/{cert,key}.pem        EMQX'in sunduğu, test CA'sıyla imzalı sertifika (10.0.2.2 = QEMU'dan ana makine)
#   <dizin>/evil/{cert,key}.pem        aynı ada ama BAŞKA bir CA'yla — sahte broker
#
#   bash firmware/test/qemu/make_test_certs.sh /tmp/fw-e2e/tls
set -euo pipefail
D=${1:?kullanım: make_test_certs.sh <dizin>}
mkdir -p "$D/good" "$D/evil"
cd "$D"
key() { openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout "$1" "${@:2}" 2>/dev/null; }
key ca.key -x509 -out ca.pem -days 30 -subj "/CN=YT Test CA"
key good/key.pem -out good.csr -subj "/CN=10.0.2.2"
printf 'subjectAltName=IP:10.0.2.2,IP:127.0.0.1,DNS:localhost\n' > san.cnf
openssl x509 -req -in good.csr -CA ca.pem -CAkey ca.key -CAcreateserial -out good/cert.pem -days 20 -extfile san.cnf 2>/dev/null
key evil/key.pem -x509 -out evil/cert.pem -days 30 -subj "/CN=10.0.2.2" -addext "subjectAltName=IP:10.0.2.2,IP:127.0.0.1"
rm -f good.csr san.cnf ca.srl ca.key
# EMQX imajdaki emqx kullanıcısıyla (uid 1000) okur.
chmod 755 good evil && chmod 644 good/* evil/* ca.pem
echo "test sertifikaları hazır: $D"
