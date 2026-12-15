# Báo cáo sửa lỗi web Vòng quay tử thần — V6.5.2
Ngày: 15/12/2026. Mã nguồn: `docs/vong-quay-lsdl7/`. Phạm vi: web dùng chung cho nhiều lớp học, không gắn cứng vào lớp 7C.

## 1. Những hạng mục đã sửa trong mã nguồn
| Hạng mục | Biện pháp | Chứng cứ |
|---|---|---|
| Chuyển giữa nhiều lớp | Thêm nút **Chơi lớp này** riêng trong cửa sổ Lớp; không phải lưu lại danh sách chỉ để chuyển lớp. | `app.mjs`, `class-state.mjs` |
| Tách dữ liệu các lớp | Mã lớp chọn riêng `selectedClassId`, ván theo `sessions[classId]`, KTTX theo `classId`; kiểm thử hai lớp có học sinh trùng mã vẫn không lẫn dữ liệu. | `tests/v65-multiclass.test.mjs` |
| Lớp còn lượt chưa xong | Chặn sửa danh sách và xóa lớp có vòng/tác vụ chưa hoàn tất. Cho phép chuyển vào lại lớp để tiếp tục chính lượt đã lưu. | `canEditClassRoster` |
| Lưu thay đổi lớp thất bại | Giao dịch lớp được khôi phục về danh sách, trạng thái chọn, lượt chơi và KTTX cũ nếu không ghi được vào trình duyệt. | `applyClassChange` |
| Chuyển lớp nhiều dữ liệu | Chuyển lớp chỉ thay mã lớp đang chọn và lưu, không sao chép toàn bộ lịch sử của mọi lớp. | `selectClassSafely` |
| Xóa lớp | Cảnh báo xác nhận xóa vĩnh viễn; chỉ xóa lượt chơi, điểm và bản ghi KTTX của lớp được chọn, giữ nguyên các lớp còn lại. | `removeAssessmentClass` |
| Lớp trùng tên | Không cho lưu tên lớp trùng nhau (sau khi chuẩn hóa), giảm rủi ro gọi nhầm lớp khi trình chiếu. | `saveClass` |
| Nhiều lớp trong menu | Cuộn danh sách lớp bên trong hộp thoại; giữ nút Chơi/Sửa rõ ràng trên màn hình nhỏ. | `v63.css` |
| Vòng quay dày | Vòng nhiệm vụ nhiều lát hẹp hiện số thứ tự trên lát và có danh sách đối chiếu đúng số ô, tên đầy đủ, xác suất; không thay đổi xác suất hoặc kết quả. | `wheel.mjs`, `v3-app.mjs` |
| Lỗi đổi điều khiển của web | Bảo vệ handler để sự kiện không phải Element cũng không làm ứng dụng văng lỗi. | `app.mjs` |
| Lưu kết quả quay | Nếu lưu không thành công, không bắt đầu hoạt cảnh và khôi phục trạng thái ván trước, gồm chứng cứ KTTX liên quan. | `v3-app.mjs` |
| Giao diện TV/điện thoại | Khắc phục tràn ô điều khiển, nút, vùng tìm kiếm và danh sách đã thoát, không bóp nhỏ vòng quay chính. | `v63.css` |

## 2. Luật chơi giữ nguyên và có kiểm thử hồi quy
- Đủ **3 lượt hoàn thành trả bài** sẽ có một lượt thẻ may mắn ở lượt kế tiếp. Sinh đôi hoàn thành tính là **1 lượt**, không phải 2.
- Học sinh nói chuyện có thể bị giáo viên nhân **×3 số vé**, giới hạn tối đa theo điều kiện của ván; có Hoàn tác.
- Học sinh đạt trên 50% rời vòng tên. Giáo viên có thể thêm lại từng bạn hoặc tất cả, giữ điểm và tín chỉ KTTX; nhiệm vụ sửa lỗi còn dở không bị tự bỏ.
- Gói câu hỏi ngẫu nhiên/cố định, sinh đôi, sổ KTTX, duyệt điểm và chống cộng trùng tiếp tục có bài kiểm thử.

## 3. Kiểm thử tự động
- GitHub Actions: `.github/workflows/vong-quay-tests.yml`.
- Node.js 24: kiểm tra cú pháp các module chính và chạy `npm test` sau mỗi lần thay đổi thư mục trò chơi.
- Hơn 180 ca hồi quy, gồm nhóm V6.5 về tách lớp, trạng thái đang dở, hoàn tác khi lưu thất bại và xóa KTTX theo lớp.
- Kết quả chính thức của lần chạy cuối cùng cần xem tại [GitHub Actions](https://github.com/mimixuka938-cloud/yy/actions/workflows/vong-quay-tests.yml).

## 4. Giới hạn và rủi ro còn phải quản lý
- Dữ liệu lớp/điểm đang lưu trong **localStorage của trình duyệt trên máy giáo viên**. Chia sẻ link không đồng bộ dữ liệu sang máy khác; cần **Tải bản sao** thường xuyên, nhất là trước xóa dữ liệu, đổi máy, xoá cache hay làm sạch trình duyệt.
- Không thể bảo đảm độ đọc từ cuối lớp hoặc chiều rộng thực tế trên mọi TV chỉ bằng kiểm thử Node. Cần thử tại TV thật ở độ phân giải và khoảng cách lớp sử dụng.
- Nhập PDF ảnh quét chưa tự OCR trong trò chơi. Cần kiểm tra bộ câu nhập trước khi sử dụng chính thức.
- Nếu cùng một trình duyệt mở nhiều tab chỉnh sửa, web ngừng ghi ở tab có phiên cũ để tránh ghi đè. Hãy chọn một tab để sử dụng.

## 5. Cách nghiệm thu nhanh trên lớp
1. Tạo lớp 7A và 7C với học sinh khác nhau, nhấn **Chơi lớp này** để chuyển qua lại mà không chỉnh sửa danh sách.
2. Quay một lượt ở 7A, chuyển 7C, thấy điểm/vòng riêng. Quay 7C rồi quay lại 7A.
3. Để 7C ở giữa một lượt, thử sửa danh sách 7C từ lớp khác: phải báo không thể sửa cho đến khi hoàn tất lượt 7C.
4. Cho 7A hoàn thành 3 lượt trả bài, kiểm tra lượt kế tiếp là thẻ may mắn; 7C vẫn có bộ đếm riêng.
5. Đánh dấu học sinh 7A nói chuyện ×3 và cho một học sinh 7C thoát vòng rồi thêm lại: không ảnh hưởng bạn/lớp còn lại.
6. Tạo sổ KTTX cho cả hai lớp; trước khi thử xóa lớp mẫu, **tải bản sao** và kiểm tra chỉ dữ liệu lớp được xóa biến mất.

**Kết luận:** Có thay đổi mã và kiểm thử tự động cụ thể. Báo cáo này không phải chứng nhận đã kiểm tra trực tiếp trên mọi TV, trình duyệt hay mọi thiết bị cá nhân.
