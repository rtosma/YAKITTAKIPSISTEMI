FROM postgres:16-alpine

# Rootless Docker / NFS (ör. /sgoinfre) ortamlarında host'tan bind-mount edilen
# initdb.d SQL dosyalarına postgres (UID 70) kullanıcısı "Permission denied"
# alabiliyor. Dosyaları imaj katmanına 644 izniyle kopyalayarak ilk kurulumun
# her ortamda hatasız çalışması sağlanır.
COPY --chmod=644 schema.sql /docker-entrypoint-initdb.d/01-schema.sql
COPY --chmod=644 seed_mock_data.sql /docker-entrypoint-initdb.d/02-seed.sql
