/* The only file to edit when adding content. Paths are relative to this folder. */
window.SITE = {
  hero: {                // the landing film. Empty video = the still picture, media/hero.jpg
    video: 'media/descent.mp4',
    poster: 'media/descent.jpg',
    brandAt: 19,         // second when the name and tagline fade in
    loop: 'media/listening.mp4',   // she keeps listening after the invitation
    loops: ['listening','listening','listening','smile','wink','listening','listening','listening','kiss','listening','listening','listening','pose'].map((n) => `media/${n}.mp4`), // mostly the stare, a flirt now and then
    music: 'media/piano.mp3',      // plays under the film and the loop
    loopStill: 'media/arrived.jpg', // covers the moment between loop clips
    musicLevel: 0.35,
  },
  portraits: [           // shown at their own shape, top to bottom, in two columns
    { src: 'media/house.jpg', alt: 'The women of Mahogany Hall in jewel-toned 1920s gowns on the grand staircase' },
    { src: 'media/ascent.jpg', alt: 'A woman in an orange beaded gown climbing the red-carpeted stairs' },
    { src: 'media/balcony.jpg', alt: 'Candlelit tables on a New Orleans iron-lace balcony at night' },
    { src: 'media/staircase.jpg', alt: 'Women in beaded 1920s dresses on a sweeping staircase beneath a chandelier' },
  ],
  emptyFrames: 6,        // frames shown until portraits are added
  waitlistUrl: '',       // form service address that accepts a POST; empty = sign-up closed
};
