d=/tmp/sH; mkdir -p $d; [ -d $d/public ] || cp -r /tmp/site2/{public,server,shared} $d/
cp -rf /tmp/c/public/. $d/public/; cp -f /tmp/c/server/*.py $d/server/; cp -f /tmp/c/shared/* $d/shared/
sed -i 's#https://cdn.jsdelivr.net/npm/three@0.160.0/build/#/three/build/#; s#https://cdn.jsdelivr.net/npm/three@0.160.0/examples/#/three/examples/#' $d/public/index.html
ln -sfn $d/shared $d/public/shared
cp /tmp/pw/hero.html $d/public/hero.html 2>/dev/null; true
