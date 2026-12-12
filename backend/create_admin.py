from getpass import getpass
from werkzeug.security import generate_password_hash
from main import db


username = input("Foydalanuvchi nomi: ").strip()
email = input("Elektron pochta: ").strip().lower()
password = getpass("Yangi parol: ")

if not username or not email or not password:
    print("Hamma maydonlarni to‘ldiring.")
    raise SystemExit(1)

existing_username = db.q(
    "SELECT id,username,email FROM users WHERE username=?",
    (username,)
).fetchone()
existing_email = db.q(
    "SELECT id,username,email FROM users WHERE email=?",
    (email,)
).fetchone()

if not existing_username or not existing_email or existing_username[0] != existing_email[0]:
    print("Foydalanuvchi nomi va elektron pochta bitta hisobga tegishli bo‘lishi kerak.")
    print("Avval FinJob’da oddiy hisob oching, keyin shu hisobning foydalanuvchi nomi va elektron pochtasini kiriting.")
    raise SystemExit(1)

user_id = existing_username[0]
db.q(
    "UPDATE users SET role='admin', password=?, token_version=COALESCE(token_version,0)+1 WHERE id=?",
    (generate_password_hash(password), user_id)
).close()

print("Administrator huquqi berildi.")
print("Endi shu foydalanuvchi nomi (yoki elektron pochta) va yangi parol bilan FinJob’ga kiring.")
