import base64,json
b=lambda p:base64.b64encode(open(p,'rb').read()).decode()
F='node_modules/@fontsource/';fonts=''
for fam,d,w in(('Cairo','cairo',700),('Cairo','cairo',900),('Lalezar','lalezar',400)):
    for sub,rng in(('arabic','U+0600-06FF,U+0750-077F,U+0870-088E,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF'),('latin','U+0000-00FF,U+2000-200B,U+2010-206F,U+20AC')):
        fonts+=f"@font-face{{font-family:{fam};font-weight:{w};font-display:swap;src:url(data:font/woff2;base64,{b(f'fonts/{d}-{sub}-{w}-normal.woff2')}) format('woff2');unicode-range:{rng}}}\n"
tex={n:'data:image/jpeg;base64,'+b(f'assets/{n}.jpg') for n in 'floor floorN wall wallN cap capN rock rockN grass cloud water'.split()};tex['puff']='data:image/png;base64,'+b('assets/puff.png')
models={n:json.load(open(f'assets/{n}.json')) for n in('hero','purple','dragon','fire','blue')}
h=open('src/index.html').read().replace('/*FONTS*/',fonts);h=h.replace('url(/*WOOD*/)','var(--wood)').replace(':root{',':root{--wood:url(data:image/jpeg;base64,'+b('assets/wood.jpg')+');',1)
s='<script>/* three.js r170 (MIT) */\n'+open('assets/three.js').read().replace('</script','<\\/script')+'</script>\n<script>const ASSETS='+json.dumps({'tex':tex,'models':models},separators=(',',':'))+';</script>\n'
for f in('models','map','chars','questions','world','audio','game','ui'):
    s+=f'<script>\n{open(f"src/{f}.js").read()}</script>\n'
open('../index.html','w').write(h.replace('<!--SCRIPTS-->',s));print(round(len(h+s)/1e6,2),'MB')
