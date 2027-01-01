process.env.APP_ENV = "test";
process.env.APP_URL = "http://localhost:3000";
process.env.AUTH_SECRET = "test-auth-secret-32chars-minimum";
process.env.SMS_MODE = "test";
process.env.SMS_TEST_CODE = "135790";
process.env.ADMIN_BOOTSTRAP_TOKEN = "test-bootstrap-token";
process.env.ALIGO_TEST_MODE = "Y";
process.env.AUTH_SMS_PROVIDER = "aligo";
process.env.SIGNUP_PHONE_VERIFICATION_REQUIRED = "true";
process.env.DISPLAY_API_KEY = "test-display-api-key-32chars-min";
const testDatabase=new URL(process.env.GAJA_TEST_DATABASE_URL ?? "postgresql://ilsan:ilsan@localhost:5432/ilsan_gaja_test")
if(!["localhost","127.0.0.1"].includes(testDatabase.hostname)||testDatabase.pathname!=="/ilsan_gaja_test") throw Error("전용 로컬 테스트 DB만 사용할 수 있습니다.")
process.env.DATABASE_URL = testDatabase.href;
