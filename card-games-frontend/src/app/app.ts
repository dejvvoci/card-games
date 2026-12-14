import { Component, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  // optional: në teste s'ka service worker të regjistruar
  private readonly swUpdate = inject(SwUpdate, { optional: true });

  ngOnInit(): void {
    const sw = this.swUpdate;
    if (!sw?.isEnabled) return;

    // Sapo një version i ri është gati, aktivizoje dhe rifresko — përndryshe pajisja mund të
    // vazhdojë të shërbejë kodin e vjetër të "cache"-uar.
    sw.versionUpdates
      .pipe(filter((evt): evt is VersionReadyEvent => evt.type === 'VERSION_READY'))
      .subscribe(() => void sw.activateUpdate().then(() => document.location.reload()));

    void sw.checkForUpdate();
    setInterval(() => void sw.checkForUpdate(), 60_000);
  }
}
