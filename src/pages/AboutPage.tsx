/** SCR-09: plain-language explanation for advisors and managers (NFR-T1). Static, no API. */
import { Link } from 'react-router-dom';
import { PageHeader, Panel, Table } from '../components/ui';
import styles from '../components/ui/ui.module.css';
import { reportsApi } from '../features/reports/api';
import { useLoad } from '../features/reports/use-load';
import { decimal } from '../features/reports/format';
import { readSession } from '../utils/session';

/** R-01..R-08 of the business analysis (section 9.3): each risk, the control a person can see, who operates it, where to look. */
export const RISK_CONTROLS: { id: string; risk: string; control: string; operator: string; to: string; where: string }[] = [
  {
    id: 'R-01',
    risk: 'Dán nhãn sinh viên',
    control: 'Điểm không hiện cho sinh viên; màn hình ghi rõ đây là gợi ý, không phải cảnh báo học vụ',
    operator: 'Cố vấn',
    to: '/about',
    where: 'Trang này',
  },
  {
    id: 'R-02',
    risk: 'Bỏ sót sinh viên trông có vẻ ổn',
    control: 'Cố vấn thêm sinh viên thủ công; giới hạn được nêu rõ',
    operator: 'Cố vấn',
    to: '/priority-list',
    where: 'Bảng việc',
  },
  {
    id: 'R-03',
    risk: 'Thiên lệch theo học phần hoặc nhóm',
    control: 'Bảng FNR theo nhóm, giới hạn chênh lệch 0,10, đạt hoặc không đạt',
    operator: 'Quản trị',
    to: '/model-quality',
    where: 'Chất lượng mô hình',
  },
  {
    id: 'R-04',
    risk: 'Cố vấn quá tải',
    control: 'Danh sách theo cột Hôm nay và Tuần; xem tải theo cố vấn',
    operator: 'Quản trị',
    to: '/coverage',
    where: 'Độ phủ',
  },
  {
    id: 'R-05',
    risk: 'Lộ dữ liệu nhạy cảm',
    control: 'Cố vấn chỉ thấy sinh viên được phân công; mọi lượt xem hồ sơ ghi nhật ký',
    operator: 'Quản trị',
    to: '/audit',
    where: 'Nhật ký',
  },
  {
    id: 'R-06',
    risk: 'Hứa quá mức về hiệu quả',
    control: 'Màn hình quản lý chỉ dùng chỉ số quy trình (liên hệ, ca đã xử lý)',
    operator: 'Quản lý',
    to: '/coverage',
    where: 'Độ phủ',
  },
  {
    id: 'R-07',
    risk: 'Kém tin cậy ở học phần mới hoặc thiếu dữ liệu',
    control: 'Hồ sơ ghi "chưa đủ dữ liệu" thay vì hiện mức rủi ro; kiểm tra drift',
    operator: 'Quản trị',
    to: '/model-quality',
    where: 'Chất lượng mô hình',
  },
  {
    id: 'R-08',
    risk: 'Trợ lý AI viết sai hoặc nhạy cảm',
    control: 'Cố vấn duyệt từng bản nháp; có thông báo khi AI không dùng được',
    operator: 'Cố vấn',
    to: '/priority-list',
    where: 'Bảng việc',
  },
];

export function RiskControlMap() {
  return (
    <Panel title="Rủi ro và cách kiểm soát">
      <Table caption="Bản đồ rủi ro và kiểm soát">
        <thead>
          <tr>
            <th scope="col">Mã</th>
            <th scope="col">Rủi ro</th>
            <th scope="col">Kiểm soát trên màn hình</th>
            <th scope="col">Vai trò vận hành</th>
            <th scope="col">Xem tại</th>
          </tr>
        </thead>
        <tbody>
          {RISK_CONTROLS.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.id}</th>
              <td>{r.risk}</td>
              <td>{r.control}</td>
              <td>{r.operator}</td>
              <td>
                <Link to={r.to}>{r.where}</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Panel>
  );
}

export function AboutPage() {
  const admin = readSession()?.role === 'admin';
  const card = useLoad(() => (admin ? reportsApi.modelCard() : Promise.resolve(null)), admin ? 'admin' : 'other');
  const evaluation = card.data?.evaluation;
  const top = evaluation?.available ? evaluation.workload_curve?.find((p) => p.k_percent === 20) : undefined;
  return (
    <div className={`${styles.page} ${styles.narrow}`}>
      <PageHeader title="Hệ thống hoạt động thế nào" />
      <Panel title="Đây là gợi ý, không phải quyết định">
        <p>
          Hệ thống không đưa ra cảnh báo học vụ và không dùng để đánh giá sinh viên. Thấy sai thì chọn không đồng ý; thấy lo thì tự thêm vào
          theo dõi.
        </p>
      </Panel>
      <Panel title="Hệ thống dùng gì">
        <ul>
          <li>Lượt nhấp học liệu, bài đã nộp và điểm.</li>
          <li>
            Thông tin đăng ký học phần, gồm giới tính, vùng, mức khó khăn của khu vực, nhóm tuổi, khuyết tật. Màn hình cố vấn không hiển thị
            các thông tin này.
          </li>
          <li>Cập nhật vào tuần 2, 4, 6 và 8 của học phần (ngày 13, 27, 41, 55).</li>
        </ul>
      </Panel>
      <Panel title="Giới hạn đã biết">
        <ul>
          <li>Hệ thống có thể bỏ sót sinh viên, kể cả người không có tên trong danh sách. Hãy thêm thủ công khi cần.</li>
          <li>Độ chính xác khác nhau nhiều giữa các học phần; học phần mới có thể kém hơn.</li>
          <li>Có người được gợi ý nhưng thực ra không cần hỗ trợ.</li>
        </ul>
      </Panel>
      {admin && (
        <Panel title="Kết quả kiểm tra hiện có">
          <p>
            Recall trong 20% đầu: {top?.recall == null ? 'chưa đo' : decimal(top.recall)} · Precision:{' '}
            {top?.precision == null ? 'chưa đo' : decimal(top.precision)}. Số liệu lấy từ thẻ mô hình, đánh giá trên dữ liệu kiểm tra.
          </p>
          <p>Giải thích cho cố vấn dựa trên sự kiện quan sát, không phải SHAP.</p>
        </Panel>
      )}
      {admin && <RiskControlMap />}
      <Panel title="Phản hồi của bạn đi đâu">
        <p>
          Dùng để đánh giá <strong>mô hình</strong>, không đánh giá cố vấn. Hệ thống không tự huấn luyện lại từ phản hồi.
        </p>
      </Panel>
      <Panel title="Ai xem được gì">
        <ul>
          <li>Cố vấn: chỉ sinh viên được phân công.</li>
          <li>Quản lý: chỉ số tổng hợp, không có danh tính.</li>
          <li>Quản trị: toàn bộ, phục vụ vận hành. Mọi lượt xem hồ sơ được ghi nhật ký.</li>
        </ul>
      </Panel>
    </div>
  );
}
