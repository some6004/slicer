export const mailDefaults = {
  "senderName": "단추연구소",
  "senderEmail": "support@danchu.me",
  "operatorEmail": "danchu_lab@danchu.me",
  "testEmail": "danchu_lab@danchu.me",
  "companyName": "단추연구소",
  "englishName": "DANCHU LAB",
  "serviceName": "3D 프린팅 자동견적 프로그램",
  "serviceUrl": "https://3d.danchu.me",
  "companyUrl": "https://danchu.me",
  "accent": "#16877f",
  "footer": "본 메일은 3D 프린팅 자동견적 서비스 이용에 따라 자동 발송되었습니다."
};
export const mailTemplates = [
  {
    "id": "signup",
    "name": "회원가입 완료",
    "timing": "가입 즉시",
    "subject": "[단추연구소] 회원가입 완료",
    "heading": "회원가입 완료",
    "body": "안녕하세요. 단추연구소입니다.\n\n{{company_name}} 고객님, 회원가입이 완료되었습니다. 계정명: {{account_name}}\n요금제: {{plan}}\n견적 페이지: {{quote_url}}\n관리자 페이지: {{admin_url}}\n무료체험에는 별도 결제가 발생하지 않습니다.\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "password_reset",
    "name": "임시 비밀번호 발급",
    "timing": "초기화 즉시",
    "subject": "[단추연구소] 임시 비밀번호 발급",
    "heading": "임시 비밀번호 발급",
    "body": "안녕하세요. 단추연구소입니다.\n\n임시 비밀번호: {{temporary_password}}\n유효기간: 발급 후 24시간\n관리자 페이지에서 임시 비밀번호로 로그인하고 새 비밀번호를 설정해 주세요. 본인의 요청이 아니라면 고객지원에 문의해 주세요.\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "password_changed",
    "name": "비밀번호 변경 완료",
    "timing": "변경 즉시",
    "subject": "[단추연구소] 비밀번호 변경 완료",
    "heading": "비밀번호 변경 완료",
    "body": "안녕하세요. 단추연구소입니다.\n\n관리자 비밀번호가 변경되었습니다. 본인의 요청이 아니라면 고객지원에 문의해 주세요.\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "trial_end",
    "name": "무료체험 종료 예정",
    "timing": "종료 7일 전",
    "subject": "[단추연구소] 무료체험 종료 예정",
    "heading": "무료체험 종료 예정",
    "body": "안녕하세요. 단추연구소입니다.\n\n무료체험 종료 예정일은 {{end_date}}입니다. 계속 이용하려면 구독 정보를 확인해 주세요.\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "paid_start",
    "name": "유료 구독 시작",
    "timing": "최초 결제 즉시",
    "subject": "[단추연구소] 유료 구독 시작",
    "heading": "유료 구독 시작",
    "body": "안녕하세요. 단추연구소입니다.\n\n{{plan}} 구독이 시작되었습니다. 결제금액: {{payment_amount}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "renewal_notice",
    "name": "정기결제 예정",
    "timing": "결제 7일 전",
    "subject": "[단추연구소] 정기결제 예정",
    "heading": "정기결제 예정",
    "body": "안녕하세요. 단추연구소입니다.\n\n{{next_billing_date}}에 {{payment_amount}} 정기결제가 예정되어 있습니다.\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "renewal_success",
    "name": "정기결제 완료",
    "timing": "결제 즉시",
    "subject": "[단추연구소] 정기결제 완료",
    "heading": "정기결제 완료",
    "body": "안녕하세요. 단추연구소입니다.\n\n정기결제가 완료되었습니다. 결제금액: {{payment_amount}} / 다음 결제일: {{next_billing_date}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "renewal_failed",
    "name": "정기결제 실패",
    "timing": "실패 즉시",
    "subject": "[단추연구소] 정기결제 실패",
    "heading": "정기결제 실패",
    "body": "안녕하세요. 단추연구소입니다.\n\n정기결제가 완료되지 않았습니다. 결제수단을 확인해 주세요.\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "plan_changed",
    "name": "요금제 변경",
    "timing": "변경 즉시",
    "subject": "[단추연구소] 요금제 변경",
    "heading": "요금제 변경",
    "body": "안녕하세요. 단추연구소입니다.\n\n변경된 요금제: {{plan}} / 적용일: {{effective_date}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "cancelled",
    "name": "구독 해지",
    "timing": "해지 즉시",
    "subject": "[단추연구소] 구독 해지",
    "heading": "구독 해지",
    "body": "안녕하세요. 단추연구소입니다.\n\n구독 해지 신청이 접수되었습니다. 이용 종료일: {{end_date}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "service_end",
    "name": "서비스 이용 종료",
    "timing": "종료 즉시",
    "subject": "[단추연구소] 서비스 이용 종료",
    "heading": "서비스 이용 종료",
    "body": "안녕하세요. 단추연구소입니다.\n\n서비스 이용이 종료되었습니다. 관리자페이지에서 열람 가능한 정보를 확인해 주세요.\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "data_deleted",
    "name": "회원 데이터 삭제 완료",
    "timing": "삭제 즉시",
    "subject": "[단추연구소] 회원 데이터 삭제 완료",
    "heading": "회원 데이터 삭제 완료",
    "body": "안녕하세요. 단추연구소입니다.\n\n보관기간이 종료된 회원 데이터의 삭제가 완료되었습니다.\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "order_received",
    "name": "신규 견적 주문 접수",
    "timing": "주문 즉시",
    "subject": "[단추연구소] 신규 견적 주문 접수",
    "heading": "신규 견적 주문 접수",
    "body": "안녕하세요. 단추연구소입니다.\n\n신규 견적 주문이 접수되었습니다. 주문번호: {{quote_number}} / 고객명: {{customer_name}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "maintenance",
    "name": "서비스 점검 안내",
    "timing": "점검 전",
    "subject": "[단추연구소] 서비스 점검 안내",
    "heading": "서비스 점검 안내",
    "body": "안녕하세요. 단추연구소입니다.\n\n서비스 점검 일정: {{schedule}}. {{notice}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "incident",
    "name": "서비스 장애 및 복구 안내",
    "timing": "필요시",
    "subject": "[단추연구소] 서비스 장애 및 복구 안내",
    "heading": "서비스 장애 및 복구 안내",
    "body": "안녕하세요. 단추연구소입니다.\n\n서비스 상태를 안내드립니다. {{notice}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "terms",
    "name": "이용약관 변경 안내",
    "timing": "시행 전",
    "subject": "[단추연구소] 이용약관 변경 안내",
    "heading": "이용약관 변경 안내",
    "body": "안녕하세요. 단추연구소입니다.\n\n이용약관 변경 시행일: {{effective_date}}. {{notice}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "privacy",
    "name": "개인정보처리방침 변경 안내",
    "timing": "시행 전",
    "subject": "[단추연구소] 개인정보처리방침 변경 안내",
    "heading": "개인정보처리방침 변경 안내",
    "body": "안녕하세요. 단추연구소입니다.\n\n개인정보처리방침 변경 시행일: {{effective_date}}. {{notice}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  },
  {
    "id": "price",
    "name": "요금제 및 가격 변경 안내",
    "timing": "변경 시행 전",
    "subject": "[단추연구소] 요금제 및 가격 변경 안내",
    "heading": "요금제 및 가격 변경 안내",
    "body": "안녕하세요. 단추연구소입니다.\n\n요금제 및 가격 변경 시행일: {{effective_date}}. {{notice}}\n\n감사합니다. 단추연구소 드림.",
    "enabled": false
  }
];

