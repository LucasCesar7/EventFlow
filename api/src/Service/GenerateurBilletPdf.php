<?php

namespace App\Service;

use App\Entity\Billet;
use Dompdf\Dompdf;
use Dompdf\Options;
use Endroid\QrCode\QrCode;
use Endroid\QrCode\Writer\SvgWriter;
use Twig\Environment;

/**
 * Génère le contenu binaire d'un billet au format PDF (avec QR code intégré).
 */
final readonly class GenerateurBilletPdf
{
    public function __construct(private Environment $twig)
    {
    }

    public function generer(Billet $billet)
    {
        $inscription = $billet->getInscription();

        if (null === $inscription) {
            throw new \LogicException('Impossible de générer un PDF pour un billet sans inscription');
        }

        $qrCode = new QrCode(
            data: (string) $billet->getCode(),
            size: 180,
            margin: 8,
        );

        $ecrivain = new SvgWriter();
        $qrCodeDataUri = $ecrivain->write($qrCode)->getDataUri();

        $html = $this->twig->render('billet/pdf.html.twig', [
            'billet' => $billet,
            'evenement' => $inscription->getEvenement(),
            'utilisateur' => $inscription->getUtilisateur(),
            'qrCodeDataUri' => $qrCodeDataUri,
        ]);

        $options = new Options();
        $options->set('defaultFont', 'DejaVu Sans');
        $options->set('defaultFont', 'DejaVu Sans');
        $options->set('isRemoteEnabled', false);

        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($html);
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return (string) $dompdf->output();
    }
}
