# ContribTracker

Ứng dụng desktop chạy **100% local** (hỗ trợ **Windows `.exe`** & **Linux `AppImage` / `.deb`**) giúp theo dõi mức độ đóng góp công việc hằng ngày/tuần/tháng kiểu GitHub Contribution Graph.

## Tính năng chính

- **Dashboard tổng hợp & Lịch tổng hợp (Overall Calendar):** Gom toàn bộ công việc vào một heatmap tổng và một lịch tháng đồng nhất.
- **Theo dõi linh hoạt từng công việc:**
  - Chế độ **Đếm số lượng (`count`)**: tuỳ chỉnh 4 ngưỡng để màu đậm dần theo khối lượng.
  - Chế độ **Có / Không (`boolean`)**: đánh dấu nhị phân hôm đó có đóng góp hay không.
  - Xem chi tiết theo **Ngày (Heatmap 52 tuần)**, **Tuần**, và **Tháng**.
- **Custom Profile cá nhân local:** Tuỳ biến tên, `@handle`, mục tiêu, avatar (chữ cái / emoji / ảnh local) và màu nhấn ứng dụng.
- **System Tray & Nhắc nhở hằng ngày:** Thu gọn xuống khay hệ thống, ghi nhanh từ menu chuột phải, và nhắc nhở desktop theo giờ hẹn.
- **Song ngữ Việt / Anh (`vi` / `en`)** & **Light / Dark / System mode** với bộ font hiện đại đóng gói offline (`Be Vietnam Pro`, `Bricolage Grotesque`, `JetBrains Mono`).
- **Lưu trữ Local & Portable:** Ghi file JSON an toàn (atomic write + tự động backup hằng ngày), hỗ trợ Portable mode lưu `data.json` cạnh file chạy, Import/Export JSON & CSV.

## Lệnh phát triển & đóng gói

```bash
npm install
npm run dev          # Chạy ứng dụng chế độ phát triển
npm run test         # Chạy unit test (Vitest)
npm run typecheck    # Kiểm tra kiểu TypeScript
npm run build        # Build production bundle
npm run dist:linux   # Đóng gói Linux (AppImage & .deb)
npm run dist:win     # Đóng gói Windows (NSIS .exe & Portable .exe)
npm run dist:all     # Đóng gói cả Linux và Windows
```
