// Built-in hymnal: public-domain hymns only (authors and translators long dead, texts published before 1929).
// Format: "# Title | Author", then verses separated by blank lines; a stanza starting "C:" is the chorus,
// which is sung after every verse.

import { seedSongs } from './data.ts'

export type Hymn = { title: string; author: string; lyrics: string; arrangement?: string }

const TEXT = `
# Rock of Ages | Augustus Toplady
Rock of Ages, cleft for me,
Let me hide myself in Thee;
Let the water and the blood,
From Thy wounded side which flowed,
Be of sin the double cure,
Save from wrath and make me pure.

Not the labours of my hands
Can fulfil Thy law's demands;
Could my zeal no respite know,
Could my tears forever flow,
All for sin could not atone;
Thou must save, and Thou alone.

Nothing in my hand I bring,
Simply to the cross I cling;
Naked, come to Thee for dress;
Helpless, look to Thee for grace;
Foul, I to the fountain fly;
Wash me, Saviour, or I die.

While I draw this fleeting breath,
When mine eyes shall close in death,
When I soar to worlds unknown,
See Thee on Thy judgment throne,
Rock of Ages, cleft for me,
Let me hide myself in Thee.

# What a Friend We Have in Jesus | Joseph Scriven
What a friend we have in Jesus,
All our sins and griefs to bear!
What a privilege to carry
Everything to God in prayer!
O what peace we often forfeit,
O what needless pain we bear,
All because we do not carry
Everything to God in prayer.

Have we trials and temptations?
Is there trouble anywhere?
We should never be discouraged;
Take it to the Lord in prayer.
Can we find a friend so faithful
Who will all our sorrows share?
Jesus knows our every weakness;
Take it to the Lord in prayer.

Are we weak and heavy-laden,
Cumbered with a load of care?
Precious Saviour, still our refuge;
Take it to the Lord in prayer.
Do thy friends despise, forsake thee?
Take it to the Lord in prayer!
In His arms He'll take and shield thee;
Thou wilt find a solace there.

# Crown Him with Many Crowns | Matthew Bridges & Godfrey Thring
Crown Him with many crowns,
The Lamb upon His throne;
Hark! how the heavenly anthem drowns
All music but its own.
Awake, my soul, and sing
Of Him who died for thee,
And hail Him as thy matchless King
Through all eternity.

Crown Him the Lord of life,
Who triumphed o'er the grave,
And rose victorious in the strife
For those He came to save.
His glories now we sing,
Who died, and rose on high,
Who died eternal life to bring,
And lives that death may die.

Crown Him the Lord of love;
Behold His hands and side,
Rich wounds, yet visible above,
In beauty glorified.
All hail, Redeemer, hail!
For Thou hast died for me;
Thy praise and glory shall not fail
Throughout eternity.

# All Hail the Power of Jesus' Name | Edward Perronet
All hail the power of Jesus' name!
Let angels prostrate fall;
Bring forth the royal diadem,
And crown Him Lord of all.
Bring forth the royal diadem,
And crown Him Lord of all.

Ye chosen seed of Israel's race,
Ye ransomed from the fall,
Hail Him who saves you by His grace,
And crown Him Lord of all.
Hail Him who saves you by His grace,
And crown Him Lord of all.

Let every kindred, every tribe,
On this terrestrial ball,
To Him all majesty ascribe,
And crown Him Lord of all.
To Him all majesty ascribe,
And crown Him Lord of all.

O that with yonder sacred throng
We at His feet may fall!
We'll join the everlasting song,
And crown Him Lord of all.
We'll join the everlasting song,
And crown Him Lord of all.

# O for a Thousand Tongues to Sing | Charles Wesley
O for a thousand tongues to sing
My great Redeemer's praise,
The glories of my God and King,
The triumphs of His grace!

My gracious Master and my God,
Assist me to proclaim,
To spread through all the earth abroad
The honours of Thy name.

Jesus! the name that charms our fears,
That bids our sorrows cease;
'Tis music in the sinner's ears,
'Tis life, and health, and peace.

He breaks the power of cancelled sin,
He sets the prisoner free;
His blood can make the foulest clean;
His blood availed for me.

# And Can It Be | Charles Wesley
And can it be that I should gain
An interest in the Saviour's blood?
Died He for me, who caused His pain?
For me, who Him to death pursued?
Amazing love! How can it be
That Thou, my God, shouldst die for me?

'Tis mystery all! The Immortal dies!
Who can explore His strange design?
In vain the firstborn seraph tries
To sound the depths of love divine.
'Tis mercy all! Let earth adore;
Let angel minds inquire no more.

He left His Father's throne above,
So free, so infinite His grace;
Emptied Himself of all but love,
And bled for Adam's helpless race.
'Tis mercy all, immense and free;
For, O my God, it found out me!

Long my imprisoned spirit lay
Fast bound in sin and nature's night;
Thine eye diffused a quickening ray;
I woke, the dungeon flamed with light;
My chains fell off, my heart was free;
I rose, went forth, and followed Thee.

No condemnation now I dread;
Jesus, and all in Him, is mine!
Alive in Him, my living Head,
And clothed in righteousness divine,
Bold I approach the eternal throne,
And claim the crown, through Christ my own.

# A Mighty Fortress Is Our God | Martin Luther, tr. Frederick Hedge
A mighty fortress is our God,
A bulwark never failing;
Our helper He, amid the flood
Of mortal ills prevailing.
For still our ancient foe
Doth seek to work us woe;
His craft and power are great,
And, armed with cruel hate,
On earth is not his equal.

Did we in our own strength confide,
Our striving would be losing,
Were not the right Man on our side,
The Man of God's own choosing.
Dost ask who that may be?
Christ Jesus, it is He;
Lord Sabaoth His name,
From age to age the same,
And He must win the battle.

And though this world, with devils filled,
Should threaten to undo us,
We will not fear, for God hath willed
His truth to triumph through us.
The prince of darkness grim,
We tremble not for him;
His rage we can endure,
For lo, his doom is sure;
One little word shall fell him.

That word above all earthly powers,
No thanks to them, abideth;
The Spirit and the gifts are ours
Through Him who with us sideth.
Let goods and kindred go,
This mortal life also;
The body they may kill;
God's truth abideth still;
His kingdom is forever.

# Come, Thou Fount of Every Blessing | Robert Robinson
Come, Thou Fount of every blessing,
Tune my heart to sing Thy grace;
Streams of mercy, never ceasing,
Call for songs of loudest praise.
Teach me some melodious sonnet,
Sung by flaming tongues above;
Praise the mount, I'm fixed upon it,
Mount of Thy redeeming love.

Here I raise my Ebenezer;
Hither by Thy help I'm come;
And I hope, by Thy good pleasure,
Safely to arrive at home.
Jesus sought me when a stranger,
Wandering from the fold of God;
He, to rescue me from danger,
Interposed His precious blood.

O to grace how great a debtor
Daily I'm constrained to be!
Let Thy goodness, like a fetter,
Bind my wandering heart to Thee.
Prone to wander, Lord, I feel it,
Prone to leave the God I love;
Here's my heart, O take and seal it,
Seal it for Thy courts above.

# Nothing but the Blood | Robert Lowry
What can wash away my sin?
Nothing but the blood of Jesus;
What can make me whole again?
Nothing but the blood of Jesus.

C:
O precious is the flow
That makes me white as snow;
No other fount I know;
Nothing but the blood of Jesus.

For my pardon this I see:
Nothing but the blood of Jesus;
For my cleansing this my plea:
Nothing but the blood of Jesus.

Nothing can for sin atone:
Nothing but the blood of Jesus;
Naught of good that I have done:
Nothing but the blood of Jesus.

This is all my hope and peace:
Nothing but the blood of Jesus;
This is all my righteousness:
Nothing but the blood of Jesus.

# There Is Power in the Blood | Lewis E. Jones
Would you be free from the burden of sin?
There's power in the blood, power in the blood;
Would you o'er evil a victory win?
There's wonderful power in the blood.

C:
There is power, power, wonder-working power
In the blood of the Lamb;
There is power, power, wonder-working power
In the precious blood of the Lamb.

Would you be free from your passion and pride?
There's power in the blood, power in the blood;
Come for a cleansing to Calvary's tide;
There's wonderful power in the blood.

Would you be whiter, much whiter than snow?
There's power in the blood, power in the blood;
Sin stains are lost in its life-giving flow;
There's wonderful power in the blood.

Would you do service for Jesus your King?
There's power in the blood, power in the blood;
Would you live daily His praises to sing?
There's wonderful power in the blood.

# When I Survey the Wondrous Cross | Isaac Watts
When I survey the wondrous cross
On which the Prince of glory died,
My richest gain I count but loss,
And pour contempt on all my pride.

Forbid it, Lord, that I should boast,
Save in the death of Christ my God!
All the vain things that charm me most,
I sacrifice them to His blood.

See from His head, His hands, His feet,
Sorrow and love flow mingled down!
Did e'er such love and sorrow meet,
Or thorns compose so rich a crown?

Were the whole realm of nature mine,
That were a present far too small;
Love so amazing, so divine,
Demands my soul, my life, my all.

# Just As I Am | Charlotte Elliott
Just as I am, without one plea,
But that Thy blood was shed for me,
And that Thou bidst me come to Thee,
O Lamb of God, I come, I come.

Just as I am, and waiting not
To rid my soul of one dark blot,
To Thee whose blood can cleanse each spot,
O Lamb of God, I come, I come.

Just as I am, though tossed about
With many a conflict, many a doubt,
Fightings within, and fears without,
O Lamb of God, I come, I come.

Just as I am, Thou wilt receive,
Wilt welcome, pardon, cleanse, relieve;
Because Thy promise I believe,
O Lamb of God, I come, I come.

# I Surrender All | Judson W. Van DeVenter
All to Jesus I surrender,
All to Him I freely give;
I will ever love and trust Him,
In His presence daily live.

C:
I surrender all, I surrender all;
All to Thee, my blessed Saviour,
I surrender all.

All to Jesus I surrender,
Humbly at His feet I bow,
Worldly pleasures all forsaken;
Take me, Jesus, take me now.

All to Jesus I surrender,
Make me, Saviour, wholly Thine;
Let me feel the Holy Spirit,
Truly know that Thou art mine.

All to Jesus I surrender,
Lord, I give myself to Thee;
Fill me with Thy love and power,
Let Thy blessing fall on me.

# Leaning on the Everlasting Arms | Elisha Hoffman
What a fellowship, what a joy divine,
Leaning on the everlasting arms;
What a blessedness, what a peace is mine,
Leaning on the everlasting arms.

C:
Leaning, leaning,
Safe and secure from all alarms;
Leaning, leaning,
Leaning on the everlasting arms.

O how sweet to walk in this pilgrim way,
Leaning on the everlasting arms;
O how bright the path grows from day to day,
Leaning on the everlasting arms.

What have I to dread, what have I to fear,
Leaning on the everlasting arms?
I have blessed peace with my Lord so near,
Leaning on the everlasting arms.

# To God Be the Glory | Fanny Crosby
To God be the glory, great things He hath done;
So loved He the world that He gave us His Son,
Who yielded His life an atonement for sin,
And opened the life gate that all may go in.

C:
Praise the Lord, praise the Lord,
Let the earth hear His voice!
Praise the Lord, praise the Lord,
Let the people rejoice!
O come to the Father through Jesus the Son,
And give Him the glory, great things He hath done.

O perfect redemption, the purchase of blood,
To every believer the promise of God;
The vilest offender who truly believes,
That moment from Jesus a pardon receives.

Great things He hath taught us, great things He hath done,
And great our rejoicing through Jesus the Son;
But purer, and higher, and greater will be
Our wonder, our transport, when Jesus we see.

# Pass Me Not, O Gentle Saviour | Fanny Crosby
Pass me not, O gentle Saviour,
Hear my humble cry;
While on others Thou art calling,
Do not pass me by.

C:
Saviour, Saviour,
Hear my humble cry;
While on others Thou art calling,
Do not pass me by.

Let me at a throne of mercy
Find a sweet relief;
Kneeling there in deep contrition,
Help my unbelief.

Trusting only in Thy merit,
Would I seek Thy face;
Heal my wounded, broken spirit,
Save me by Thy grace.

Thou the spring of all my comfort,
More than life to me,
Whom have I on earth beside Thee?
Whom in heaven but Thee?

# 'Tis So Sweet to Trust in Jesus | Louisa M. R. Stead
'Tis so sweet to trust in Jesus,
Just to take Him at His word;
Just to rest upon His promise;
Just to know, "Thus saith the Lord."

C:
Jesus, Jesus, how I trust Him!
How I've proved Him o'er and o'er!
Jesus, Jesus, precious Jesus!
O for grace to trust Him more!

O how sweet to trust in Jesus,
Just to trust His cleansing blood;
Just in simple faith to plunge me
'Neath the healing, cleansing flood!

Yes, 'tis sweet to trust in Jesus,
Just from sin and self to cease;
Just from Jesus simply taking
Life and rest, and joy and peace.

I'm so glad I learned to trust Thee,
Precious Jesus, Saviour, Friend;
And I know that Thou art with me,
Wilt be with me to the end.

# I Need Thee Every Hour | Annie S. Hawks
I need Thee every hour,
Most gracious Lord;
No tender voice like Thine
Can peace afford.

C:
I need Thee, O I need Thee;
Every hour I need Thee!
O bless me now, my Saviour,
I come to Thee.

I need Thee every hour,
Stay Thou nearby;
Temptations lose their power
When Thou art nigh.

I need Thee every hour,
In joy or pain;
Come quickly and abide,
Or life is vain.

I need Thee every hour,
Most Holy One;
O make me Thine indeed,
Thou blessed Son.

# Standing on the Promises | R. Kelso Carter
Standing on the promises of Christ my King,
Through eternal ages let His praises ring;
Glory in the highest, I will shout and sing,
Standing on the promises of God.

C:
Standing, standing,
Standing on the promises of God my Saviour;
Standing, standing,
I'm standing on the promises of God.

Standing on the promises that cannot fail,
When the howling storms of doubt and fear assail,
By the living Word of God I shall prevail,
Standing on the promises of God.

Standing on the promises I now can see
Perfect, present cleansing in the blood for me;
Standing in the liberty where Christ makes free,
Standing on the promises of God.

Standing on the promises of Christ the Lord,
Bound to Him eternally by love's strong cord,
Overcoming daily with the Spirit's sword,
Standing on the promises of God.

# Trust and Obey | John H. Sammis
When we walk with the Lord
In the light of His word,
What a glory He sheds on our way!
While we do His good will,
He abides with us still,
And with all who will trust and obey.

C:
Trust and obey,
For there's no other way
To be happy in Jesus,
But to trust and obey.

Not a burden we bear,
Not a sorrow we share,
But our toil He doth richly repay;
Not a grief or a loss,
Not a frown or a cross,
But is blest if we trust and obey.

Then in fellowship sweet
We will sit at His feet,
Or we'll walk by His side in the way;
What He says we will do,
Where He sends we will go;
Never fear, only trust and obey.

# There Is a Fountain | William Cowper
There is a fountain filled with blood
Drawn from Immanuel's veins;
And sinners, plunged beneath that flood,
Lose all their guilty stains.

The dying thief rejoiced to see
That fountain in his day;
And there have I, as vile as he,
Washed all my sins away.

Dear dying Lamb, Thy precious blood
Shall never lose its power,
Till all the ransomed church of God
Be saved, to sin no more.

E'er since, by faith, I saw the stream
Thy flowing wounds supply,
Redeeming love has been my theme,
And shall be till I die.

# Onward, Christian Soldiers | Sabine Baring-Gould
Onward, Christian soldiers,
Marching as to war,
With the cross of Jesus
Going on before.
Christ, the royal Master,
Leads against the foe;
Forward into battle
See His banners go!

C:
Onward, Christian soldiers,
Marching as to war,
With the cross of Jesus
Going on before.

Like a mighty army
Moves the church of God;
Brothers, we are treading
Where the saints have trod.
We are not divided,
All one body we,
One in hope and doctrine,
One in charity.

Onward then, ye people,
Join our happy throng,
Blend with ours your voices
In the triumph song.
Glory, laud, and honour
Unto Christ the King;
This through countless ages
Men and angels sing.

# Abide with Me | Henry F. Lyte
Abide with me; fast falls the eventide;
The darkness deepens; Lord, with me abide.
When other helpers fail and comforts flee,
Help of the helpless, O abide with me.

Swift to its close ebbs out life's little day;
Earth's joys grow dim; its glories pass away;
Change and decay in all around I see;
O Thou who changest not, abide with me.

I need Thy presence every passing hour.
What but Thy grace can foil the tempter's power?
Who, like Thyself, my guide and stay can be?
Through cloud and sunshine, Lord, abide with me.

Hold Thou Thy cross before my closing eyes;
Shine through the gloom and point me to the skies.
Heaven's morning breaks, and earth's vain shadows flee;
In life, in death, O Lord, abide with me.

# Nearer, My God, to Thee | Sarah F. Adams
Nearer, my God, to Thee,
Nearer to Thee!
E'en though it be a cross
That raiseth me,
Still all my song shall be,
Nearer, my God, to Thee;
Nearer, my God, to Thee,
Nearer to Thee!

Though like the wanderer,
The sun gone down,
Darkness be over me,
My rest a stone;
Yet in my dreams I'd be
Nearer, my God, to Thee;
Nearer, my God, to Thee,
Nearer to Thee!

There let the way appear,
Steps unto heaven;
All that Thou sendest me,
In mercy given;
Angels to beckon me
Nearer, my God, to Thee;
Nearer, my God, to Thee,
Nearer to Thee!

# Praise to the Lord, the Almighty | Joachim Neander, tr. Catherine Winkworth
Praise to the Lord, the Almighty, the King of creation!
O my soul, praise Him, for He is thy health and salvation!
All ye who hear,
Now to His temple draw near;
Praise Him in glad adoration.

Praise to the Lord, who o'er all things so wondrously reigneth,
Shelters thee under His wings, yea, so gently sustaineth!
Hast thou not seen
How thy desires e'er have been
Granted in what He ordaineth?

Praise to the Lord, who doth prosper thy work and defend thee;
Surely His goodness and mercy here daily attend thee.
Ponder anew
What the Almighty can do,
If with His love He befriend thee.

Praise to the Lord! O let all that is in me adore Him!
All that hath life and breath, come now with praises before Him.
Let the Amen
Sound from His people again;
Gladly for aye we adore Him.

# Doxology | Thomas Ken
Praise God, from whom all blessings flow;
Praise Him, all creatures here below;
Praise Him above, ye heavenly host;
Praise Father, Son, and Holy Ghost.

# Fairest Lord Jesus | German hymn, tr. Joseph A. Seiss
Fairest Lord Jesus,
Ruler of all nature,
O Thou of God and man the Son,
Thee will I cherish,
Thee will I honour,
Thou, my soul's glory, joy, and crown.

Fair are the meadows,
Fairer still the woodlands,
Robed in the blooming garb of spring;
Jesus is fairer,
Jesus is purer,
Who makes the woeful heart to sing.

Fair is the sunshine,
Fairer still the moonlight,
And all the twinkling starry host;
Jesus shines brighter,
Jesus shines purer
Than all the angels heaven can boast.

Beautiful Saviour!
Lord of all the nations!
Son of God and Son of Man!
Glory and honour,
Praise, adoration,
Now and forevermore be Thine.

# Jesus, Lover of My Soul | Charles Wesley
Jesus, lover of my soul,
Let me to Thy bosom fly,
While the nearer waters roll,
While the tempest still is high.
Hide me, O my Saviour, hide,
Till the storm of life is past;
Safe into the haven guide;
O receive my soul at last.

Other refuge have I none,
Hangs my helpless soul on Thee;
Leave, ah! leave me not alone,
Still support and comfort me.
All my trust on Thee is stayed,
All my help from Thee I bring;
Cover my defenceless head
With the shadow of Thy wing.

Plenteous grace with Thee is found,
Grace to cover all my sin;
Let the healing streams abound;
Make and keep me pure within.
Thou of life the fountain art,
Freely let me take of Thee;
Spring Thou up within my heart;
Rise to all eternity.

# Love Divine, All Loves Excelling | Charles Wesley
Love divine, all loves excelling,
Joy of heaven, to earth come down;
Fix in us Thy humble dwelling;
All Thy faithful mercies crown!
Jesus, Thou art all compassion,
Pure, unbounded love Thou art;
Visit us with Thy salvation;
Enter every trembling heart.

Come, Almighty to deliver,
Let us all Thy life receive;
Suddenly return and never,
Nevermore Thy temples leave.
Thee we would be always blessing,
Serve Thee as Thy hosts above,
Pray and praise Thee without ceasing,
Glory in Thy perfect love.

Finish, then, Thy new creation;
Pure and spotless let us be.
Let us see Thy great salvation
Perfectly restored in Thee;
Changed from glory into glory,
Till in heaven we take our place,
Till we cast our crowns before Thee,
Lost in wonder, love, and praise.

# Christ the Lord Is Risen Today | Charles Wesley
Christ the Lord is risen today, Alleluia!
Earth and heaven in chorus say, Alleluia!
Raise your joys and triumphs high, Alleluia!
Sing, ye heavens, and earth, reply, Alleluia!

Love's redeeming work is done, Alleluia!
Fought the fight, the battle won, Alleluia!
Death in vain forbids Him rise, Alleluia!
Christ has opened paradise, Alleluia!

Lives again our glorious King, Alleluia!
Where, O death, is now thy sting? Alleluia!
Once He died our souls to save, Alleluia!
Where's thy victory, boasting grave? Alleluia!

Soar we now where Christ has led, Alleluia!
Following our exalted Head, Alleluia!
Made like Him, like Him we rise, Alleluia!
Ours the cross, the grave, the skies, Alleluia!

# Softly and Tenderly | Will L. Thompson
Softly and tenderly Jesus is calling,
Calling for you and for me;
See, on the portals He's waiting and watching,
Watching for you and for me.

C:
Come home, come home,
Ye who are weary, come home;
Earnestly, tenderly, Jesus is calling,
Calling, O sinner, come home!

Why should we tarry when Jesus is pleading,
Pleading for you and for me?
Why should we linger and heed not His mercies,
Mercies for you and for me?

O for the wonderful love He has promised,
Promised for you and for me!
Though we have sinned, He has mercy and pardon,
Pardon for you and for me.

# Sweet Hour of Prayer | William W. Walford
Sweet hour of prayer! sweet hour of prayer!
That calls me from a world of care,
And bids me at my Father's throne
Make all my wants and wishes known.
In seasons of distress and grief,
My soul has often found relief,
And oft escaped the tempter's snare
By thy return, sweet hour of prayer!

Sweet hour of prayer! sweet hour of prayer!
The joys I feel, the bliss I share,
Of those whose anxious spirits burn
With strong desires for thy return!
With such I hasten to the place
Where God my Saviour shows His face,
And gladly take my station there,
And wait for thee, sweet hour of prayer!

Sweet hour of prayer! sweet hour of prayer!
Thy wings shall my petition bear
To Him whose truth and faithfulness
Engage the waiting soul to bless.
And since He bids me seek His face,
Believe His word and trust His grace,
I'll cast on Him my every care,
And wait for thee, sweet hour of prayer!

# Count Your Blessings | Johnson Oatman Jr.
When upon life's billows you are tempest tossed,
When you are discouraged, thinking all is lost,
Count your many blessings, name them one by one,
And it will surprise you what the Lord hath done.

C:
Count your blessings, name them one by one;
Count your blessings, see what God hath done!
Count your blessings, name them one by one,
And it will surprise you what the Lord hath done.

Are you ever burdened with a load of care?
Does the cross seem heavy you are called to bear?
Count your many blessings, every doubt will fly,
And you will keep singing as the days go by.

So, amid the conflict whether great or small,
Do not be discouraged, God is over all;
Count your many blessings, angels will attend,
Help and comfort give you to your journey's end.

# When We All Get to Heaven | Eliza E. Hewitt
Sing the wondrous love of Jesus,
Sing His mercy and His grace;
In the mansions bright and blessed
He'll prepare for us a place.

C:
When we all get to heaven,
What a day of rejoicing that will be!
When we all see Jesus,
We'll sing and shout the victory!

While we walk the pilgrim pathway,
Clouds will overspread the sky;
But when travelling days are over,
Not a shadow, not a sigh.

Let us then be true and faithful,
Trusting, serving every day;
Just one glimpse of Him in glory
Will the toils of life repay.

Onward to the prize before us!
Soon His beauty we'll behold;
Soon the pearly gates will open;
We shall tread the streets of gold.

# Shall We Gather at the River | Robert Lowry
Shall we gather at the river,
Where bright angel feet have trod,
With its crystal tide forever
Flowing by the throne of God?

C:
Yes, we'll gather at the river,
The beautiful, the beautiful river;
Gather with the saints at the river
That flows by the throne of God.

On the margin of the river,
Washing up its silver spray,
We will walk and worship ever,
All the happy golden day.

Soon we'll reach the shining river,
Soon our pilgrimage will cease;
Soon our happy hearts will quiver
With the melody of peace.

# This Is My Father's World | Maltbie D. Babcock
This is my Father's world,
And to my listening ears
All nature sings, and round me rings
The music of the spheres.
This is my Father's world:
I rest me in the thought
Of rocks and trees, of skies and seas;
His hand the wonders wrought.

This is my Father's world,
The birds their carols raise,
The morning light, the lily white,
Declare their Maker's praise.
This is my Father's world:
He shines in all that's fair;
In the rustling grass I hear Him pass;
He speaks to me everywhere.

This is my Father's world.
O let me ne'er forget
That though the wrong seems oft so strong,
God is the ruler yet.
This is my Father's world:
The battle is not done;
Jesus who died shall be satisfied,
And earth and heaven be one.

# Take My Life and Let It Be | Frances R. Havergal
Take my life, and let it be
Consecrated, Lord, to Thee.
Take my moments and my days;
Let them flow in ceaseless praise.

Take my hands, and let them move
At the impulse of Thy love.
Take my feet, and let them be
Swift and beautiful for Thee.

Take my voice, and let me sing
Always, only, for my King.
Take my lips, and let them be
Filled with messages from Thee.

Take my will, and make it Thine;
It shall be no longer mine.
Take my heart, it is Thine own;
It shall be Thy royal throne.

Take my love, my Lord, I pour
At Thy feet its treasure store.
Take myself, and I will be
Ever, only, all for Thee.

# My Jesus, I Love Thee | William R. Featherston
My Jesus, I love Thee, I know Thou art mine;
For Thee all the follies of sin I resign.
My gracious Redeemer, my Saviour art Thou;
If ever I loved Thee, my Jesus, 'tis now.

I love Thee because Thou hast first loved me,
And purchased my pardon on Calvary's tree.
I love Thee for wearing the thorns on Thy brow;
If ever I loved Thee, my Jesus, 'tis now.

I'll love Thee in life, I will love Thee in death,
And praise Thee as long as Thou lendest me breath;
And say when the death dew lies cold on my brow,
If ever I loved Thee, my Jesus, 'tis now.

In mansions of glory and endless delight,
I'll ever adore Thee in heaven so bright;
I'll sing with the glittering crown on my brow;
If ever I loved Thee, my Jesus, 'tis now.

# Jesus Paid It All | Elvina M. Hall
I hear the Saviour say,
"Thy strength indeed is small;
Child of weakness, watch and pray,
Find in Me thine all in all."

C:
Jesus paid it all,
All to Him I owe;
Sin had left a crimson stain,
He washed it white as snow.

Lord, now indeed I find
Thy power, and Thine alone,
Can change the leper's spots
And melt the heart of stone.

For nothing good have I
Whereby Thy grace to claim;
I'll wash my garments white
In the blood of Calvary's Lamb.

And when, before the throne,
I stand in Him complete,
"Jesus died my soul to save,"
My lips shall still repeat.

# At the Cross | Isaac Watts & Ralph E. Hudson
Alas! and did my Saviour bleed,
And did my Sovereign die?
Would He devote that sacred head
For such a worm as I?

C:
At the cross, at the cross where I first saw the light,
And the burden of my heart rolled away,
It was there by faith I received my sight,
And now I am happy all the day!

Was it for crimes that I have done,
He groaned upon the tree?
Amazing pity! grace unknown!
And love beyond degree!

But drops of grief can ne'er repay
The debt of love I owe;
Here, Lord, I give myself away;
'Tis all that I can do.

# Glory to His Name | Elisha Hoffman
Down at the cross where my Saviour died,
Down where for cleansing from sin I cried,
There to my heart was the blood applied;
Glory to His name!

C:
Glory to His name,
Glory to His name;
There to my heart was the blood applied;
Glory to His name!

I am so wondrously saved from sin,
Jesus so sweetly abides within,
There at the cross where He took me in;
Glory to His name!

O precious fountain that saves from sin,
I am so glad I have entered in;
There Jesus saves me and keeps me clean;
Glory to His name!

Come to this fountain so rich and sweet,
Cast thy poor soul at the Saviour's feet;
Plunge in today, and be made complete;
Glory to His name!

# He Leadeth Me | Joseph H. Gilmore
He leadeth me, O blessed thought!
O words with heavenly comfort fraught!
Whate'er I do, where'er I be,
Still 'tis God's hand that leadeth me.

C:
He leadeth me, He leadeth me,
By His own hand He leadeth me;
His faithful follower I would be,
For by His hand He leadeth me.

Sometimes 'mid scenes of deepest gloom,
Sometimes where Eden's bowers bloom,
By waters still, o'er troubled sea,
Still 'tis His hand that leadeth me.

Lord, I would place my hand in Thine,
Nor ever murmur nor repine;
Content, whatever lot I see,
Since 'tis my God that leadeth me.

And when my task on earth is done,
When by Thy grace the victory's won,
E'en death's cold wave I will not flee,
Since God through Jordan leadeth me.

# In the Garden | C. Austin Miles
I come to the garden alone,
While the dew is still on the roses,
And the voice I hear falling on my ear,
The Son of God discloses.

C:
And He walks with me, and He talks with me,
And He tells me I am His own;
And the joy we share as we tarry there,
None other has ever known.

He speaks, and the sound of His voice
Is so sweet the birds hush their singing,
And the melody that He gave to me
Within my heart is ringing.

I'd stay in the garden with Him,
Though the night around me be falling,
But He bids me go; through the voice of woe
His voice to me is calling.

# O Worship the King | Robert Grant
O worship the King, all glorious above,
And gratefully sing His wonderful love;
Our Shield and Defender, the Ancient of Days,
Pavilioned in splendour and girded with praise.

O tell of His might, O sing of His grace,
Whose robe is the light, whose canopy space;
His chariots of wrath the deep thunderclouds form,
And dark is His path on the wings of the storm.

Thy bountiful care, what tongue can recite?
It breathes in the air, it shines in the light;
It streams from the hills, it descends to the plain,
And sweetly distils in the dew and the rain.

Frail children of dust, and feeble as frail,
In Thee do we trust, nor find Thee to fail;
Thy mercies how tender, how firm to the end,
Our Maker, Defender, Redeemer, and Friend!

# Come, Thou Almighty King | Anonymous
Come, Thou Almighty King,
Help us Thy name to sing,
Help us to praise!
Father all glorious,
O'er all victorious,
Come, and reign over us,
Ancient of Days!

Come, Thou Incarnate Word,
Gird on Thy mighty sword,
Our prayer attend!
Come, and Thy people bless,
And give Thy word success;
Spirit of holiness,
On us descend!

Come, Holy Comforter,
Thy sacred witness bear
In this glad hour!
Thou who almighty art,
Now rule in every heart,
And ne'er from us depart,
Spirit of power!

To Thee, great One in Three,
Eternal praises be,
Hence evermore!
Thy sovereign majesty
May we in glory see,
And to eternity
Love and adore!

# Now Thank We All Our God | Martin Rinkart, tr. Catherine Winkworth
Now thank we all our God
With heart and hands and voices,
Who wondrous things hath done,
In whom His world rejoices;
Who from our mothers' arms
Hath blessed us on our way
With countless gifts of love,
And still is ours today.

O may this bounteous God
Through all our life be near us,
With ever joyful hearts
And blessed peace to cheer us;
And keep us in His grace,
And guide us when perplexed,
And free us from all ills
In this world and the next.

All praise and thanks to God
The Father now be given,
The Son, and Him who reigns
With them in highest heaven,
The one eternal God,
Whom earth and heaven adore;
For thus it was, is now,
And shall be evermore.

# Guide Me, O Thou Great Jehovah | William Williams, tr. Peter Williams
Guide me, O Thou great Jehovah,
Pilgrim through this barren land.
I am weak, but Thou art mighty;
Hold me with Thy powerful hand.
Bread of heaven, bread of heaven,
Feed me till I want no more;
Feed me till I want no more.

Open now the crystal fountain,
Whence the healing stream doth flow;
Let the fire and cloudy pillar
Lead me all my journey through.
Strong deliverer, strong deliverer,
Be Thou still my strength and shield;
Be Thou still my strength and shield.

When I tread the verge of Jordan,
Bid my anxious fears subside;
Death of death and hell's destruction,
Land me safe on Canaan's side.
Songs of praises, songs of praises
I will ever give to Thee;
I will ever give to Thee.

# All Creatures of Our God and King | Francis of Assisi, tr. William H. Draper
All creatures of our God and King,
Lift up your voice and with us sing,
Alleluia! Alleluia!
Thou burning sun with golden beam,
Thou silver moon with softer gleam!
O praise Him! O praise Him!
Alleluia! Alleluia! Alleluia!

Thou rushing wind that art so strong,
Ye clouds that sail in heaven along,
O praise Him! Alleluia!
Thou rising morn, in praise rejoice,
Ye lights of evening, find a voice!
O praise Him! O praise Him!
Alleluia! Alleluia! Alleluia!

Let all things their Creator bless,
And worship Him in humbleness,
O praise Him! Alleluia!
Praise, praise the Father, praise the Son,
And praise the Spirit, Three in One!
O praise Him! O praise Him!
Alleluia! Alleluia! Alleluia!

# Joyful, Joyful, We Adore Thee | Henry van Dyke
Joyful, joyful, we adore Thee,
God of glory, Lord of love;
Hearts unfold like flowers before Thee,
Opening to the sun above.
Melt the clouds of sin and sadness;
Drive the dark of doubt away;
Giver of immortal gladness,
Fill us with the light of day!

All Thy works with joy surround Thee,
Earth and heaven reflect Thy rays,
Stars and angels sing around Thee,
Centre of unbroken praise.
Field and forest, vale and mountain,
Flowery meadow, flashing sea,
Singing bird and flowing fountain
Call us to rejoice in Thee.

Mortals, join the happy chorus
Which the morning stars began;
Father love is reigning o'er us,
Brother love binds man to man.
Ever singing, march we onward,
Victors in the midst of strife;
Joyful music leads us sunward
In the triumph song of life.

# Higher Ground | Johnson Oatman Jr.
I'm pressing on the upward way,
New heights I'm gaining every day;
Still praying as I onward bound,
"Lord, plant my feet on higher ground."

C:
Lord, lift me up and let me stand,
By faith, on heaven's tableland,
A higher plane than I have found;
Lord, plant my feet on higher ground.

My heart has no desire to stay
Where doubts arise and fears dismay;
Though some may dwell where those abound,
My prayer, my aim, is higher ground.

I want to live above the world,
Though Satan's darts at me are hurled;
For faith has caught the joyful sound,
The song of saints on higher ground.

# When the Roll Is Called Up Yonder | James M. Black
When the trumpet of the Lord shall sound, and time shall be no more,
And the morning breaks, eternal, bright and fair;
When the saved of earth shall gather over on the other shore,
And the roll is called up yonder, I'll be there.

C:
When the roll is called up yonder,
When the roll is called up yonder,
When the roll is called up yonder,
When the roll is called up yonder, I'll be there.

On that bright and cloudless morning when the dead in Christ shall rise,
And the glory of His resurrection share;
When His chosen ones shall gather to their home beyond the skies,
And the roll is called up yonder, I'll be there.

Let us labour for the Master from the dawn till setting sun;
Let us talk of all His wondrous love and care;
Then when all of life is over, and our work on earth is done,
And the roll is called up yonder, I'll be there.

# I Love to Tell the Story | A. Katherine Hankey
I love to tell the story
Of unseen things above,
Of Jesus and His glory,
Of Jesus and His love.
I love to tell the story,
Because I know 'tis true;
It satisfies my longings
As nothing else can do.

C:
I love to tell the story,
'Twill be my theme in glory
To tell the old, old story
Of Jesus and His love.

I love to tell the story;
More wonderful it seems
Than all the golden fancies
Of all our golden dreams.
I love to tell the story,
It did so much for me;
And that is just the reason
I tell it now to thee.

I love to tell the story,
For those who know it best
Seem hungering and thirsting
To hear it like the rest.
And when, in scenes of glory,
I sing the new, new song,
'Twill be the old, old story
That I have loved so long.

# Stand Up, Stand Up for Jesus | George Duffield Jr.
Stand up, stand up for Jesus,
Ye soldiers of the cross;
Lift high His royal banner,
It must not suffer loss.
From victory unto victory
His army shall He lead,
Till every foe is vanquished,
And Christ is Lord indeed.

Stand up, stand up for Jesus,
Stand in His strength alone;
The arm of flesh will fail you,
Ye dare not trust your own.
Put on the gospel armour,
Each piece put on with prayer;
Where duty calls or danger,
Be never wanting there.

Stand up, stand up for Jesus,
The strife will not be long;
This day the noise of battle,
The next the victor's song.
To those who vanquish evil
A crown of life shall be;
They with the King of glory
Shall reign eternally.

# Jesus Shall Reign | Isaac Watts
Jesus shall reign where'er the sun
Does his successive journeys run;
His kingdom spread from shore to shore,
Till moons shall wax and wane no more.

To Him shall endless prayer be made,
And endless praises crown His head;
His name like sweet perfume shall rise
With every morning sacrifice.

People and realms of every tongue
Dwell on His love with sweetest song;
And infant voices shall proclaim
Their early blessings on His name.

Let every creature rise and bring
Peculiar honours to our King;
Angels descend with songs again,
And earth repeat the loud amen!

# O God, Our Help in Ages Past | Isaac Watts
O God, our help in ages past,
Our hope for years to come,
Our shelter from the stormy blast,
And our eternal home.

Under the shadow of Thy throne
Thy saints have dwelt secure;
Sufficient is Thine arm alone,
And our defence is sure.

Before the hills in order stood,
Or earth received her frame,
From everlasting Thou art God,
To endless years the same.

A thousand ages in Thy sight
Are like an evening gone;
Short as the watch that ends the night
Before the rising sun.

O God, our help in ages past,
Our hope for years to come,
Be Thou our guard while troubles last,
And our eternal home.

# Immortal, Invisible, God Only Wise | Walter Chalmers Smith
Immortal, invisible, God only wise,
In light inaccessible hid from our eyes,
Most blessed, most glorious, the Ancient of Days,
Almighty, victorious, Thy great name we praise.

Unresting, unhasting, and silent as light,
Nor wanting, nor wasting, Thou rulest in might;
Thy justice like mountains high soaring above
Thy clouds, which are fountains of goodness and love.

To all, life Thou givest, to both great and small;
In all life Thou livest, the true life of all;
We blossom and flourish as leaves on the tree,
And wither and perish, but naught changeth Thee.

Great Father of glory, pure Father of light,
Thine angels adore Thee, all veiling their sight;
All praise we would render; O help us to see
'Tis only the splendour of light hideth Thee!

# Redeemed, How I Love to Proclaim It | Fanny Crosby
Redeemed, how I love to proclaim it!
Redeemed by the blood of the Lamb;
Redeemed through His infinite mercy,
His child, and forever, I am.

C:
Redeemed, redeemed,
Redeemed by the blood of the Lamb;
Redeemed, redeemed,
His child, and forever, I am.

Redeemed, and so happy in Jesus,
No language my rapture can tell;
I know that the light of His presence
With me doth continually dwell.

I know I shall see in His beauty
The King in whose law I delight;
Who lovingly guardeth my footsteps,
And giveth me songs in the night.

# Jesus Loves Me | Anna B. Warner
Jesus loves me! This I know,
For the Bible tells me so;
Little ones to Him belong;
They are weak, but He is strong.

C:
Yes, Jesus loves me!
Yes, Jesus loves me!
Yes, Jesus loves me!
The Bible tells me so.

Jesus loves me! He who died
Heaven's gate to open wide;
He will wash away my sin,
Let His little child come in.

Jesus loves me! He will stay
Close beside me all the way;
Thou hast bled and died for me;
I will henceforth live for Thee.

# Savior, Like a Shepherd Lead Us | Dorothy A. Thrupp
Saviour, like a shepherd lead us,
Much we need Thy tender care;
In Thy pleasant pastures feed us,
For our use Thy folds prepare.
Blessed Jesus, blessed Jesus!
Thou hast bought us, Thine we are.
Blessed Jesus, blessed Jesus!
Thou hast bought us, Thine we are.

We are Thine, Thou dost befriend us,
Be the guardian of our way;
Keep Thy flock, from sin defend us,
Seek us when we go astray.
Blessed Jesus, blessed Jesus!
Hear, O hear us when we pray.
Blessed Jesus, blessed Jesus!
Hear, O hear us when we pray.

Thou hast promised to receive us,
Poor and sinful though we be;
Thou hast mercy to relieve us,
Grace to cleanse and power to free.
Blessed Jesus, blessed Jesus!
Early let us turn to Thee.
Blessed Jesus, blessed Jesus!
Early let us turn to Thee.

# Joy to the World | Isaac Watts
Joy to the world, the Lord is come!
Let earth receive her King;
Let every heart prepare Him room,
And heaven and nature sing,
And heaven and nature sing,
And heaven, and heaven, and nature sing.

Joy to the earth, the Saviour reigns!
Let men their songs employ;
While fields and floods, rocks, hills, and plains
Repeat the sounding joy,
Repeat the sounding joy,
Repeat, repeat the sounding joy.

He rules the world with truth and grace,
And makes the nations prove
The glories of His righteousness,
And wonders of His love,
And wonders of His love,
And wonders, wonders of His love.

# O Come, All Ye Faithful | John F. Wade, tr. Frederick Oakeley
O come, all ye faithful, joyful and triumphant,
O come ye, O come ye to Bethlehem;
Come and behold Him, born the King of angels;

C:
O come, let us adore Him,
O come, let us adore Him,
O come, let us adore Him,
Christ the Lord.

Sing, choirs of angels, sing in exultation;
Sing, all ye citizens of heaven above!
Glory to God, all glory in the highest;

Yea, Lord, we greet Thee, born this happy morning;
Jesus, to Thee be all glory given;
Word of the Father, now in flesh appearing;

# Silent Night | Joseph Mohr, tr. John F. Young
Silent night, holy night,
All is calm, all is bright
Round yon virgin mother and child.
Holy infant so tender and mild,
Sleep in heavenly peace,
Sleep in heavenly peace.

Silent night, holy night,
Shepherds quake at the sight;
Glories stream from heaven afar,
Heavenly hosts sing Alleluia!
Christ the Saviour is born,
Christ the Saviour is born!

Silent night, holy night,
Son of God, love's pure light;
Radiant beams from Thy holy face
With the dawn of redeeming grace,
Jesus, Lord, at Thy birth,
Jesus, Lord, at Thy birth.

# Hark! The Herald Angels Sing | Charles Wesley
Hark! the herald angels sing,
"Glory to the newborn King;
Peace on earth, and mercy mild,
God and sinners reconciled!"
Joyful, all ye nations, rise,
Join the triumph of the skies;
With th'angelic host proclaim,
"Christ is born in Bethlehem!"
Hark! the herald angels sing,
"Glory to the newborn King!"

Christ, by highest heaven adored;
Christ, the everlasting Lord;
Late in time behold Him come,
Offspring of a virgin's womb.
Veiled in flesh the Godhead see;
Hail the incarnate Deity,
Pleased as man with men to dwell,
Jesus, our Emmanuel.
Hark! the herald angels sing,
"Glory to the newborn King!"

Hail the heaven-born Prince of Peace!
Hail the Sun of Righteousness!
Light and life to all He brings,
Risen with healing in His wings.
Mild He lays His glory by,
Born that man no more may die,
Born to raise the sons of earth,
Born to give them second birth.
Hark! the herald angels sing,
"Glory to the newborn King!"

# O Little Town of Bethlehem | Phillips Brooks
O little town of Bethlehem,
How still we see thee lie!
Above thy deep and dreamless sleep
The silent stars go by.
Yet in thy dark streets shineth
The everlasting Light;
The hopes and fears of all the years
Are met in thee tonight.

For Christ is born of Mary,
And gathered all above,
While mortals sleep, the angels keep
Their watch of wondering love.
O morning stars, together
Proclaim the holy birth,
And praises sing to God the King,
And peace to men on earth!

O holy Child of Bethlehem,
Descend to us, we pray;
Cast out our sin, and enter in,
Be born in us today.
We hear the Christmas angels
The great glad tidings tell;
O come to us, abide with us,
Our Lord Emmanuel!

# Away in a Manger | Anonymous
Away in a manger, no crib for a bed,
The little Lord Jesus laid down His sweet head;
The stars in the sky looked down where He lay,
The little Lord Jesus asleep on the hay.

The cattle are lowing, the baby awakes,
But little Lord Jesus, no crying He makes;
I love Thee, Lord Jesus, look down from the sky
And stay by my cradle till morning is nigh.

Be near me, Lord Jesus, I ask Thee to stay
Close by me forever, and love me, I pray;
Bless all the dear children in Thy tender care,
And take us to heaven to live with Thee there.

# The First Noel | Traditional English carol
The first Noel the angel did say
Was to certain poor shepherds in fields as they lay;
In fields where they lay keeping their sheep,
On a cold winter's night that was so deep.

C:
Noel, Noel, Noel, Noel,
Born is the King of Israel.

They looked up and saw a star
Shining in the east beyond them far;
And to the earth it gave great light,
And so it continued both day and night.

This star drew nigh to the northwest,
O'er Bethlehem it took its rest;
And there it did both stop and stay,
Right over the place where Jesus lay.

# Angels We Have Heard on High | French carol, tr. James Chadwick
Angels we have heard on high
Sweetly singing o'er the plains,
And the mountains in reply
Echoing their joyous strains.

C:
Gloria in excelsis Deo!
Gloria in excelsis Deo!

Shepherds, why this jubilee?
Why your joyous strains prolong?
What the gladsome tidings be
Which inspire your heavenly song?

Come to Bethlehem and see
Him whose birth the angels sing;
Come, adore on bended knee
Christ the Lord, the newborn King.

# It Came Upon the Midnight Clear | Edmund H. Sears
It came upon the midnight clear,
That glorious song of old,
From angels bending near the earth
To touch their harps of gold:
"Peace on the earth, goodwill to men,
From heaven's all-gracious King."
The world in solemn stillness lay,
To hear the angels sing.

Still through the cloven skies they come,
With peaceful wings unfurled,
And still their heavenly music floats
O'er all the weary world;
Above its sad and lowly plains,
They bend on hovering wing,
And ever o'er its Babel sounds
The blessed angels sing.

For lo! the days are hastening on,
By prophet bards foretold,
When with the ever-circling years
Comes round the age of gold;
When peace shall over all the earth
Its ancient splendours fling,
And the whole world give back the song
Which now the angels sing.
`

const parsed: Hymn[] = TEXT.split(/^# /m).filter(b => b.trim()).map(block => {
  const [head, ...rest] = block.split('\n')
  const [title, author] = head.split('|').map(s => s.trim())
  let verses = 0
  let chorus = false
  const parts = rest.join('\n').trim().split(/\n\s*\n/).map(stanza => {
    if (stanza.startsWith('C:')) return (chorus = true), `[Chorus]\n${stanza.slice(2).trim()}`
    return `[Verse ${++verses}]\n${stanza.trim()}`
  })
  // A chorus is sung after every verse.
  const arrangement = chorus ? Array.from({ length: verses }, (_, i) => `V${i + 1} C`).join(' ') : undefined
  return { title, author, lyrics: parts.join('\n\n'), arrangement }
})

// The starter songs are hymns too, so one deleted from your songs can be found here again.
export const hymns: Hymn[] = [...parsed, ...seedSongs.filter(x => x.copyright === 'Public Domain').map(x => ({ title: x.title, author: x.author ?? '', lyrics: x.lyrics, arrangement: x.arrangement }))]
