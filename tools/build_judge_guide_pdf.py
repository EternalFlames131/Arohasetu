import os
import subprocess
import time
import shutil
import pypdf

src = os.path.abspath('docs/source/ArohaSetu_Judge_Defense_And_System_Functioning_Guide.html')
out = os.path.abspath('docs/ArohaSetu_Judge_Defense_And_System_Functioning_Guide.pdf')
downloads_out = r'C:\Users\samra\Dropbox\PC\Downloads\ArohaSetu_Judge_Defense_And_System_Functioning_Guide.pdf'

edge = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
if not os.path.exists(edge):
    edge = r'C:\Program Files\Microsoft\Edge\Application\msedge.exe'

if os.path.exists(out):
    os.remove(out)

src_url = 'file:///' + src.replace('\\', '/')
cmd = [
    edge,
    '--headless=new',
    '--run-all-compositor-stages-before-draw',
    '--no-pdf-header-footer',
    f'--print-to-pdf={out}',
    src_url
]
print(f'Running Edge headless to render: {out}')
subprocess.run(cmd, check=True)
time.sleep(2)

if os.path.exists(out):
    size = os.path.getsize(out)
    print(f'Generated PDF size: {size} bytes')
    shutil.copy(out, downloads_out)
    print(f'Copied to Downloads: {downloads_out}')

    reader = pypdf.PdfReader(out)
    print(f'Num pages: {len(reader.pages)}')
    for i, page in enumerate(reader.pages):
        text = page.extract_text()
        first_line = text.splitlines()[0] if text.splitlines() else 'EMPTY'
        print(f'  Page {i+1}: length={len(text)} chars | header: {first_line[:70]}')
else:
    print('ERROR: PDF was not created!')
