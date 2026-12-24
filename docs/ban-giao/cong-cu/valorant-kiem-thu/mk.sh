# mk.sh <src> <dst> <port>
src=$1; d=$2; port=$3
[ -f $d/pid ] && kill $(cat $d/pid) 2>/dev/null; sleep .5
mkdir -p $d; [ -d $d/public ] || cp -r /tmp/site2/{public,server,shared} $d/
cp -rf $src/public/. $d/public/; cp -f $src/server/*.py $d/server/; cp -f $src/shared/* $d/shared/ 2>/dev/null
sed -i 's#https://cdn.jsdelivr.net/npm/three@0.160.0/build/#/three/build/#; s#https://cdn.jsdelivr.net/npm/three@0.160.0/examples/#/three/examples/#' $d/public/index.html
sed -i "s/^BUY_TIME = .*/BUY_TIME = ${BUY:-5}.0/; s/^END_TIME = .*/END_TIME = 2.0/; s/^START_CREDITS = .*/START_CREDITS = 9000/" $d/server/fps_match.py
sed -i "s/^MOVE_CHECK = .*/MOVE_CHECK = ${MOVE:-False}/" $d/server/fps_match.py  # các bài thử dịch chuyển người chơi thẳng tới chỗ cần thử (tp); riêng move.js cần MOVE=True
cd $d; UB2AM_DB=$d/t.db PORT=$port nohup python3 -m server.app > log 2>&1 & echo $! > $d/pid
