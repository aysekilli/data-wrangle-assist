# Data Wrangle Assist

CSV ve Excel tablo verilerini görsel olarak incelemek, tek tıkla temizlemek (anlık önce/sonra farkı ve geri alma ile) ve temiz CSV + çalıştırılabilir Python (`pandas`) scripti dışa aktarmak için yerel FastAPI + React uygulaması.

## Özellikler
- **Çoklu CSV / Excel Yönetimi:** Birden fazla dosyayı aynı anda yükleme, SHA-256 içerik hash'i ile birebir duplicate dosyaları görsel grafikte tespit edip tek tıkla silme ve kalan dosyaları `pd.concat` ile birleştirme.
- **Sağlık Özeti (Canlı Önce/Sonra):** Satır sayısı, eksik veri yüzdesi, duplicate satır sayısı ve bellek kullanımı.
- **Tek Tıkla Temizlik:** Duplicate satır silme, eksik veri doldurma/silme (sütun grafiği ile), aykırı değer kırpma/silme (IQR / Z-score + Boxplot), sabit sütun silme, metin standardizasyonu ve tip dönüştürme.
- **Görsel EDA:** İnteraktif Pearson/Spearman korelasyon matrisi (heatmap) + sütun dağılımları (histogram, boxplot, kategori dağılımı).
- **Geri Al & Canlı Python Kodu:** Adım geçmişi (Undo / Reset) ve her adımda birebir güncellenen `pandas` scripti (`.csv` ve `.py` indirme).

## Tek Komutla Çalıştırma (Windows PowerShell)
```powershell
.\start.ps1
```
Tarayıcıda `http://127.0.0.1:5173` adresini açın.

## Manuel Kurulum
```powershell
# Backend
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Frontend
cd ..\frontend
npm install
```
