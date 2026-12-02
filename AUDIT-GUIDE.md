# AUDIT-GUIDE — O‘qituvchi oldida loyihani himoya qilish va namoyish yo‘riqnomasi

Ushbu qo‘llanma **"Zero Trust arxitekturasini audit qilishning zamonaviy yondashuvlari"** mavzusidagi **ZeroTrust Audit Center** platformasini o‘qituvchi oldida bosqichma-bosqich namoyish qilish va hisobot uchun skrinshotlar olish ketma-ketligini o‘z ichiga oladi.

---

## 0-bosqich. Tizimni tayyorlash

1. Loyiha papkasida `start.bat` ni ishga tushiring va `http://localhost:8500` ochilishini kuting.
2. Ikkinchi konsolda `show-credentials.bat` ni ochib qo‘ying (unda login, parol va har 30 soniyada yangilanadigan 6-raqamli TOTP kodlar ko‘rinadi).
3. Toza namoyish uchun `reset-lab.bat` orqali eski loglarni tozalab oling.

---

## 1-bosqich. Bo‘sh holat va Arxitekturani ko‘rsatish (1-skrinshot)

1. **Overview** sahifasini oching: tizimda soxta statistika yo‘qligini va bo‘sh holatda chiroyli *Empty State* ko‘rsatilishini tushuntiring.
2. **Live Architecture** sahifasiga o‘ting: 10 ta Zero Trust komponenti (`Employee`, `Administrator`, `Auditor`, `Identity Provider`, `Device Posture Service`, `PEP Gateway`, `Policy Engine`, `Policy Administrator`, `Protected Resources`, `Audit Engine`) orasidagi bog‘lanishni ko‘rsating.
3. **[Skrinshot #1]:** Live Architecture umumiy ko‘rinishi.

---

## 2-bosqich. Keycloak OIDC + TOTP MFA orqali kirish va Access Request Lab

1. Yuqori o‘ng burchakdagi **Tizimga kirish (Keycloak)** tugmasini bosing.
2. **Administrator** (`jamshid.alimov`) hisobini tanlang, `show-credentials.bat` dan parol va joriy 6-raqamli TOTP kodni kiriting -> tizimga kiring.
3. **Access Request Lab** sahifasiga o‘ting va 3 ta ssenariyni ko‘rsating:
   - `Aziza Karimova (employee)` + `DEV-EMP-001` + `employee-portal` -> **HTTP 200 ACCESS GRANTED** (`ALLOW`).
   - `Aziza Karimova (employee)` + `DEV-EMP-001` + `admin-portal` -> **HTTP 403 ACCESS DENIED** (*Least Privilege* buzilishi).
   - `Aziza Karimova (employee)` + `DEV-UNK-999` + `employee-portal` -> **HTTP 403 ACCESS DENIED** (*Device Posture* noma’lum/non-compliant).
4. **Live Architecture** sahifasiga qayting — so‘nggi so‘rov treysi bo‘yicha yashil (`ALLOW`) yoki qizil (`DENY`) jonli animatsiyani va Request Inspector ma’lumotlarini ko‘rsating.
5. **[Skrinshot #2]:** Access Request Lab javobi (`HTTP 403 ACCESS DENIED`) va Live Architecture qizil signal treysi.

---

## 3-bosqich. Dinamik Sessiya Bekor Qilinishi — Continuous Evaluation (Eng muhim demo)

1. **Access Request Lab** sahifasining pastki qismidagi **Continuous Evaluation — Live Session Demo** bo‘limiga tushing.
2. **Live Employee Sessiyasini Boshlash** tugmasini bosing:
   - Employee (`aziza.karimova`) `DEV-EMP-001` orqali `employee-portal` ga ulanadi va har 2.5 soniyada haqiqiy HTTP so‘rov yubora boshlaydi (`HTTP 200 ACCESS GRANTED`).
3. **Active Sessions** sahifasida (yoki shu oynadagi Sessiya ID bo‘yicha) faol sessiya ochilganini ko‘rsating.
4. Endi **DEV-EMP-001 → High Risk (Admin)** tugmasini bosing (yoki *Identity & Devices* sahifasida `DEV-EMP-001` xavfini `High Risk` ga o‘zgartiring).
5. Kuzatiladigan real jarayon:
   - Policy Engine qurilmani qayta baholaydi (`Policy Re-evaluated`).
   - Policy Administrator sessiyani darhol `REVOKED` holatiga o‘tkazadi (`Session Revoked`).
   - 2.5 soniyalik navbatdagi so‘rovda PEP Gateway haqiqiy **HTTP 403 — ACCESS REVOKED** javobini qaytaradi.
   - Ekranda **PA Bekor qilish tezligi (ms)** va **PEP Birinchi bloklash vaqti (ms)** ko‘rinadi.
6. **[Skrinshot #3]:** Live Session Demo jadvalidagi `HTTP 200` dan `HTTP 403 ACCESS REVOKED` ga o‘tish va o‘lchangan kechikish vaqti.
7. Namoyishdan so‘ng **Low Risk'ga tiklash** tugmasini bosing.

---

## 4-bosqich. Mustaqil Security Audit (6 ta asosiy + 3 ta qo‘shimcha test)

1. **Security Audit** sahifasiga o‘ting.
2. **Run Full Audit** tugmasini bosing (`admin` yoki `auditor` sifatida kirilgan bo‘lishi kerak).
3. Jonli skanerlash progress barini va WebSocket orqali birma-bir chiqayotgan 9 ta test kartasini ko‘rsating:
   - **Test 1:** Identity Verification (`HTTP 401`)
   - **Test 2:** Least Privilege (`HTTP 403`)
   - **Test 3:** Device Posture Verification (`HTTP 403`)
   - **Test 4:** Continuous Evaluation (`REVOKED`)
   - **Test 5:** Dynamic Access Revocation (`HTTP 403`)
   - **Test 6:** Microsegmentation (Audit Runner `zt_edge` dan `protected-resources:8001` ga bevosita ulanish Docker `internal: true` tarmog‘i tomonidan bloklanishi — `ConnectError`)
   - **Test 7–9:** Admin ruxsat etilgan kirish (`200`), Noto‘g‘ri JWT rad etilishi (`401`), OPA ishlamay qolganda **Fail-Closed** (`503 DENY`).
4. Istalgan test kartasini (masalan, **Test 6 Microsegmentation**) bosib, **Dalil (Evidence)** modal oynasini oching.
5. **[Skrinshot #4]:** Security Audit sahifasi (100% PASS kartalari va grafiklar).

---

## 5-bosqich. Live Monitoring, Overview va Audit Reports

1. **Live Monitoring** sahifasini ochib, WebSocket orqali tushgan barcha hodisalar (`Authentication Success`, `Access Allowed`, `Access Denied`, `Device Risk Changed`, `Policy Re-evaluated`, `Session Revoked`, `Audit Started`, `Audit Completed`) va qidiruv/filterlashni ko‘rsating.
2. **Overview** sahifasiga qaytib, endi barcha 8 ta KPI va 6 ta grafik haqiqiy ma’lumotlar bilan to‘lganini ko‘rsating.
3. **[Skrinshot #5]:** To‘liq ma’lumotlarga ega Overview Dashboard.
4. **Audit Reports** sahifasiga o‘ting, hisobotda **Real tekshirilgan mexanizmlar** va **Simulyatsiya qilingan qurilma atributlari** alohida ajratilganini ko‘rsating, **JSON / CSV eksport** yoki **Chop etish / PDF** tugmasini sinab ko‘ring.
5. **[Skrinshot #6]:** Audit Reports sahifasi (chop etishga tayyor hisobot ko‘rinishi).
