# sample pension

React/Vite로 만든 sample pension 홈페이지입니다. 회원 인증에는 Supabase Auth를 사용하고, 예약·회원 프로필·객실 및 사이트 설정은 Edge Function을 통해 Supabase PostgreSQL에 저장합니다.

## Supabase 설정

1. 현재 사이트에 연결된 Supabase 프로젝트의 **SQL Editor**에서 [`supabase/migrations/20260826000000_create_booking_kv_store.sql`](supabase/migrations/20260826000000_create_booking_kv_store.sql) 전체를 실행합니다. 이 SQL은 앱에서 사용하는 `public.kv_store_7b35bfe3` 테이블을 준비하고 브라우저의 직접 접근을 차단합니다. 기존 행을 덮어쓰지 않으며, 초기 객실 설정은 공개 API가 처음 호출될 때 서버에서 생성합니다.
2. Supabase의 **Edge Functions → Secrets**에서 관리자 초기 등록용 `ADMIN_SETUP_CODE`를 설정합니다. `SUPABASE_URL`과 `SUPABASE_SERVICE_ROLE_KEY`는 Edge Function에서만 사용합니다. 관리자 코드와 서비스 역할 키를 GitHub, 프런트엔드, SQL에 넣지 마세요. `utils/supabase/info.tsx`의 프로젝트 ID와 `anon` 키는 브라우저용 공개 설정입니다.
3. **Figma Make 설정**에서 Supabase Edge Function을 재배포합니다. 사이트는 `make-server-c44276a8`을 호출하며, 이 함수에 `supabase/functions/server/index.tsx`의 최신 코드가 배포되어야 합니다. 함수 이름이 바뀌어도 DB 테이블 이름(`kv_store_7b35bfe3`)은 그대로입니다. GitHub로 코드를 푸시해도 SQL 실행이나 함수 배포는 자동으로 되지 않습니다.
4. 아래 요청을 순서대로 실행합니다. 첫 번째는 함수 배포 여부만, 두 번째는 함수에서 DB를 읽을 수 있는지까지 확인합니다. `<PROJECT_REF>`와 `<PUBLIC_ANON_KEY>`는 `utils/supabase/info.tsx`의 공개 설정값으로 바꿉니다.

   ```sh
   curl -fsS -H "apikey: <PUBLIC_ANON_KEY>" -H "Authorization: Bearer <PUBLIC_ANON_KEY>" "https://<PROJECT_REF>.supabase.co/functions/v1/make-server-c44276a8/health"
   curl -fsS -H "apikey: <PUBLIC_ANON_KEY>" -H "Authorization: Bearer <PUBLIC_ANON_KEY>" "https://<PROJECT_REF>.supabase.co/functions/v1/make-server-c44276a8/public"
   ```

   정상이라면 첫 요청은 `{"status":"ok"}`, 두 번째는 `rooms`와 `content`가 포함된 JSON을 반환합니다. JSON 응답으로 `404 NOT_FOUND`가 나오면 프로젝트 ID와 함수 배포 이름을 확인하세요. 텍스트 응답으로 `404 Not Found`가 나오면 함수에는 도달했지만 최신 코드의 경로가 반영되지 않았는지 확인하세요. 공개 API 요청은 현재 프로젝트의 공개 `anon` JWT를 사용하며, 회원·관리자 요청은 함수 내부에서 사용자 토큰과 권한을 검사합니다.

운영에 사용하기 전에는 테스트 계정으로 회원가입부터 예약·취소까지 확인하세요. 현재 결제와 환불은 데모 처리이며, 같은 객실·날짜에 예약이 동시에 들어왔을 때 중복을 막으려면 예약 확인과 재고 확보를 하나의 DB 트랜잭션으로 묶는 작업이 필요합니다.

### 테이블과 관리자 로그인

- 앱이 직접 만든 테이블은 `public.kv_store_7b35bfe3` 하나입니다. `profile:`(회원 프로필과 역할), `booking:`(예약), `inventory:`(객실·날짜별 재고), `config:`(객실·일정 조건·콘텐츠)를 다른 키로 구분합니다. Supabase가 관리하는 별도 계정 테이블 `auth.users`는 **Authentication → Users**에서 확인할 수 있습니다.
- 최초 관리자: 사이트에서 회원가입하고 이메일 인증을 완료한 뒤, **MEMBER → 최초 관리자 등록**에서 `ADMIN_SETUP_CODE`로 등록합니다. 일반 회원으로 로그인한 상태라면 마이페이지에서도 등록을 시작할 수 있습니다. 이미 등록된 관리자는 이후 **로그인** 탭에서 이메일과 비밀번호만 입력합니다.
- `/health`가 `404 NOT_FOUND`이면 함수 배포부터 확인하세요. SQL만 실행해도 함수가 배포되지는 않습니다.

## GitHub 연결

1. GitHub에서 빈 저장소를 만듭니다. 처음에는 **Private**을 권장합니다. 이미 로컬에 커밋이 있으므로 GitHub에서 README 등의 초기 파일을 추가하지 않습니다.
2. 이 프로젝트의 로컬 Git 저장소에서 아래 명령을 실행합니다. `OWNER/REPO`는 실제 저장소 경로로 바꿉니다.

   ```sh
   gh auth login --hostname github.com --git-protocol https --web
   git remote add origin https://github.com/OWNER/REPO.git
   git push -u origin main
   ```

   `origin`이 이미 있다면 `git remote get-url origin`으로 대상을 먼저 확인하세요. 주소를 바꾸려는 경우에만 `git remote set-url origin https://github.com/OWNER/REPO.git`를 사용합니다.
3. GitHub **Actions → Verify frontend**에서 설치·타입 검사·빌드 결과를 확인합니다. 이 검사는 `main`에 대한 푸시와 풀 리퀘스트에서 실행되며, Supabase 시크릿은 필요하지 않습니다.

### 로컬 빌드

Node.js 22와 pnpm 10.34.3을 사용합니다.

```sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm build
```
