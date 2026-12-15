# PT ABBA Indonesia · Dashboard 3D pabrik copper cathode

Dashboard 3D pabrik copper cathode 50.000 t/thn (heap leach, solvent extraction, electrowinning) di Sungai Mak, Bone Bolango, Gorontalo. Tiap alat menampilkan aliran, neraca massa dan neraca panas per jam operasi seksi.

Proyek mata kuliah Desain Proses Industri. PT ABBA Indonesia adalah perusahaan fiktif. Tata letak, model alat dan angka di sini adalah hasil desain tugas, bukan data pabrik nyata.

## Menjalankan
Situs statis, tanpa build. Buka lewat server lokal (bukan `file://`), misalnya:

```
python -m http.server 8000
```

lalu buka http://localhost:8000.

## Sumber data dan lisensi
- DEM: DEMNAS, Badan Informasi Geospasial. Cincin luar: AWS Terrain Tiles (Terrarium).
- Citra: Sentinel-2 cloudless 2016 by EOX IT Services GmbH (CC BY 4.0, contains modified Copernicus Sentinel data 2016).
- Three.js (MIT), lihat `vendor/THREE_LICENSE.txt`.
- Huruf: Barlow (Google Fonts, SIL Open Font License).
