import zipfile
z = zipfile.ZipFile(r'apps/mobile/android/app/build/outputs/apk/release/app-release.apk')
names = z.namelist()
sql = [n for n in names if 'sqlite' in n.lower()]
print('entries:', len(names))
print('sqlite entries:', len(sql))
for n in sql[:6]: print('  ', n)